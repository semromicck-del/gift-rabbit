/**
 * Прикладной сервис бота: связывает Telegram-пользователя с леджером,
 * инвентарём и играми. Никакой сети — всё тестируется напрямую.
 */
import { ACCOUNT, Ledger } from "../core/ledger.js";
import { Inventory } from "../core/inventory.js";
import { toNano } from "../core/money.js";
import { commit, newServerSeed, rollFloat } from "../core/rng.js";
import { playDiceRound } from "../engine/diceEngine.js";
import { runUpgrade } from "../engine/upgradeEngine.js";
import { BOXES, boxPrice, buildPool, drawModel, poolChances, poolEv } from "../games/boxes.js";
const DEMO_DEPOSIT = toNano("100");
const STARTER_MODEL = "basic";
const STARTER_PRICE = toNano("8");
export class GameService {
    ledger = new Ledger();
    inventory = new Inventory();
    users = new Map();
    txCounter = 0;
    constructor(options = {}) {
        if (options.seedVault !== false)
            this.seedVault();
    }
    /** Снимок всего состояния: пользователи, счётчики, деньги, инвентарь. */
    toSnapshot() {
        return {
            version: 1,
            users: [...this.users.values()],
            txCounter: this.txCounter,
            ledger: this.ledger.toSnapshot(),
            inventory: this.inventory.toSnapshot(),
        };
    }
    static fromSnapshot(snapshot) {
        const service = new GameService({ seedVault: false });
        service.users = new Map(snapshot.users.map((user) => [user.telegramId, user]));
        service.txCounter = snapshot.txCounter ?? 0;
        service.ledger.loadFrom(snapshot.ledger);
        service.inventory.loadFrom(snapshot.inventory);
        return service;
    }
    /** Стартовый сток дома — в проде наполняется депозитами и рейком. */
    seedVault() {
        const stock = [
            { model: "cat", price: "10", count: 3 },
            { model: "bear", price: "15", count: 2 },
            { model: "rare", price: "40", count: 1 },
        ];
        for (const row of stock) {
            for (let i = 0; i < row.count; i++) {
                this.inventory.add({
                    id: `house-${row.model}-${i}`,
                    nftAddress: `EQhouse-${row.model}-${i}`,
                    collection: "gifts",
                    model: row.model,
                    priceNano: toNano(row.price),
                    owner: { kind: "house", id: "house" },
                });
            }
        }
    }
    nextTxId(prefix) {
        this.txCounter += 1;
        return `${prefix}:${this.txCounter}`;
    }
    ensureUser(telegramId, name) {
        const existing = this.users.get(telegramId);
        if (existing)
            return existing;
        const serverSeed = newServerSeed();
        const user = {
            id: `tg:${telegramId}`,
            telegramId,
            name,
            serverSeed,
            clientSeed: `client-${telegramId}-${Date.now()}`,
            commitment: commit(serverSeed),
            nonce: 0,
            starterGranted: false,
        };
        this.userGrant(user);
        this.users.set(telegramId, user);
        return user;
    }
    userGrant(user) {
        this.ledger.post({
            id: this.nextTxId("demo-deposit"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -DEMO_DEPOSIT },
                { account: ACCOUNT.userAvailable(user.id), delta: DEMO_DEPOSIT },
            ],
            meta: { type: "demo_deposit", userId: user.id },
        });
    }
    /** Демо-выдача предмета, чтобы игрок мог зайти в апгрейдер. */
    grantStarterItem(user) {
        const index = this.inventory.byState("vaulted").length + Date.now();
        return this.inventory.add({
            id: `demo-${user.telegramId}-${index}`,
            nftAddress: `EQdemo-${user.telegramId}-${index}`,
            collection: "gifts",
            model: STARTER_MODEL,
            priceNano: STARTER_PRICE,
            owner: { kind: "user", id: user.id },
        });
    }
    ctxFor(user, game) {
        const ctx = {
            serverSeed: user.serverSeed,
            clientSeed: user.clientSeed,
            nonce: user.nonce,
            game,
        };
        user.nonce += 1;
        return ctx;
    }
    balances(user) {
        return this.ledger.userBalance(user.id);
    }
    playDice(user, amountNano, chance) {
        const result = playDiceRound({
            ledger: this.ledger,
            userId: user.id,
            amountNano,
            chance,
            ctx: this.ctxFor(user, "dice"),
            roundId: this.nextTxId("dice"),
        });
        return {
            win: result.win,
            roll: result.roll,
            chance: result.chance,
            payoutNano: result.payoutNano,
            amountNano,
        };
    }
    /** Демо-склад: поддерживаем минимальный запас, чтобы боксы не пустели. */
    ensureStock(minPerModel = 3) {
        const catalog = [
            { model: "cat", price: "10" },
            { model: "bear", price: "15" },
            { model: "rare", price: "40" },
        ];
        const have = new Map(this.inventory.houseModels().map((row) => [row.model, row.count]));
        let added = 0;
        for (const entry of catalog) {
            const current = have.get(entry.model) ?? 0;
            for (let i = current; i < minPerModel; i++) {
                const stamp = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
                this.inventory.add({
                    id: `house-${entry.model}-${stamp}`,
                    nftAddress: `EQhouse-${entry.model}-${stamp}`,
                    collection: "gifts",
                    model: entry.model,
                    priceNano: toNano(entry.price),
                    owner: { kind: "house", id: "house" },
                });
                added++;
            }
        }
        return added;
    }
    /** Пополнение вручную: только для админа, деньги приходят «снаружи». */
    adminCredit(telegramId, name, amountNano) {
        if (amountNano <= 0n)
            throw new Error("Сумма должна быть больше нуля");
        const user = this.ensureUser(telegramId, name || "Игрок");
        this.ledger.post({
            id: this.nextTxId("admin-credit"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: amountNano },
            ],
            meta: { type: "admin_credit", userId: user.id },
        });
        return user;
    }
    ownedItems(user) {
        return this.inventory
            .byState("vaulted")
            .filter((i) => i.owner.kind === "user" && i.owner.id === user.id);
    }
    /** Список боксов, собранных из реального стока дома. */
    boxes() {
        const house = this.inventory.houseModels();
        return BOXES.flatMap((def) => {
            const pool = buildPool(def, house);
            if (pool.length === 0)
                return [];
            const price = boxPrice(def, house);
            if (!price)
                return [];
            return [
                {
                    id: def.id,
                    name: def.name,
                    hint: def.hint,
                    image: def.image,
                    priceNano: price,
                    evNano: poolEv(pool),
                    chances: poolChances(pool),
                },
            ];
        });
    }
    openBox(user, boxId) {
        const def = BOXES.find((b) => b.id === boxId);
        if (!def)
            throw new Error("Такого бокса нет");
        const house = this.inventory.houseModels();
        const pool = buildPool(def, house);
        if (pool.length === 0)
            throw new Error("Бокс пуст");
        const price = boxPrice(def, house);
        if (!price)
            throw new Error("Бокс недоступен");
        if (this.balances(user).available < price)
            throw new Error("Недостаточно средств");
        const spinId = this.nextTxId("box");
        this.ledger.post({
            id: spinId,
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -price },
                { account: ACCOUNT.houseBank, delta: price },
            ],
            meta: { type: "box", boxId, userId: user.id },
        });
        const roll = rollFloat(this.ctxFor(user, "box"));
        const model = drawModel(pool, roll);
        const item = this.inventory.reserve(model, spinId, { houseOnly: true });
        if (!item) {
            // сток кончился между расчётом цены и броском — возвращаем деньги
            this.ledger.post({
                id: `${spinId}:refund`,
                entries: [
                    { account: ACCOUNT.houseBank, delta: -price },
                    { account: ACCOUNT.userAvailable(user.id), delta: price },
                ],
                meta: { type: "box_refund", boxId },
            });
            throw new Error("Предмет закончился, деньги возвращены");
        }
        this.inventory.award(item.id, user.id);
        return { priceNano: price, model, roll, item };
    }
    /** Цели апгрейда — только реально доступные в вольте. */
    upgradeTargets(user) {
        const owned = this.ownedItems(user);
        const stakePrice = owned.length > 0 ? owned[0].priceNano : STARTER_PRICE;
        return this.inventory
            .availableModels(user.id)
            .filter((m) => m.priceNano > stakePrice)
            .sort((a, b) => Number(a.priceNano - b.priceNano));
    }
    playUpgrade(user, model) {
        let owned = this.ownedItems(user);
        if (owned.length === 0) {
            this.grantStarterItem(user);
            owned = this.ownedItems(user);
        }
        const stake = owned.reduce((min, item) => (item.priceNano < min.priceNano ? item : min), owned[0]);
        try {
            const outcome = runUpgrade({
                inventory: this.inventory,
                userId: user.id,
                stakeItemId: stake.id,
                targetModel: model,
                ctx: this.ctxFor(user, "upgrade"),
                spinId: this.nextTxId("spin"),
            });
            return { ok: true, outcome };
        }
        catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
    }
    userItems(user) {
        return [...this.inventory.byState("vaulted"), ...this.inventory.byState("sold")].filter((i) => i.owner.kind === "user" && i.owner.id === user.id);
    }
    fairness(user) {
        return { commitment: user.commitment, nonce: user.nonce };
    }
}
