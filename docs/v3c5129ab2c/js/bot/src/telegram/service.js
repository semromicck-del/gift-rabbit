/**
 * Прикладной сервис бота: связывает Telegram-пользователя с леджером,
 * инвентарём и играми. Никакой сети — всё тестируется напрямую.
 */
import { ACCOUNT, Ledger } from "../core/ledger.js";
import { Inventory } from "../core/inventory.js";
import { toNano, mulFloatFloor } from "../core/money.js";
import { commit, newServerSeed, rollFloat, rollFloatAt } from "../core/rng.js";
import { playDiceRound } from "../engine/diceEngine.js";
import { runUpgrade } from "../engine/upgradeEngine.js";
import { BOXES, boxPrice, buildPool, drawModel, poolChances, poolEv } from "../games/boxes.js";
import { ROW_OPTIONS, actualRtp, assertRows, multiplierFor, multipliers } from "../games/plinko.js";
import { CASES, caseEv, caseRtp, caseWeightTotal, findCase, pickCasePrize } from "../games/cases.js";
const DEMO_DEPOSIT = toNano("100");
const STARTER_MODEL = "basic";
const STARTER_PRICE = toNano("8");
export class GameService {
    ledger = new Ledger();
    inventory = new Inventory();
    users = new Map();
    txCounter = 0;
    pot = null;
    potHistory = [];
    static POT_TICKET = 10n * 1000000000n;
    static POT_RAKE = 0.07;
    static POT_ROUND_MS = 40_000;
    static POT_MIN_PLAYERS = 2;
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
            pot: this.pot,
            potHistory: this.potHistory,
        };
    }
    static fromSnapshot(snapshot) {
        const service = new GameService({ seedVault: false });
        service.users = new Map(snapshot.users.map((user) => [user.telegramId, user]));
        service.txCounter = snapshot.txCounter ?? 0;
        service.ledger.loadFrom(snapshot.ledger);
        service.inventory.loadFrom(snapshot.inventory);
        service.pot = snapshot.pot ?? null;
        service.potHistory = snapshot.potHistory ?? [];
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
    // ---------- Бесплатный подарок ----------
    static FREE_GIFT_COOLDOWN_MS = 24 * 60 * 60 * 1000;
    static FREE_GIFT_MIN = 3;
    static FREE_GIFT_MAX = 10;
    giftInfo(user, now = Date.now()) {
        const last = user.lastGiftAt ?? 0;
        const nextAt = last > 0 ? last + GameService.FREE_GIFT_COOLDOWN_MS : null;
        return {
            nextAt: nextAt && nextAt > now ? nextAt : null,
            min: GameService.FREE_GIFT_MIN,
            max: GameService.FREE_GIFT_MAX,
        };
    }
    /** Забрать бесплатный подарок: раз в 24 часа, случайно от MIN до MAX ⭐. */
    claimFreeGift(user, now = Date.now(), amountStars) {
        const last = user.lastGiftAt ?? 0;
        const nextAt = last > 0 ? last + GameService.FREE_GIFT_COOLDOWN_MS : 0;
        if (nextAt > now) {
            const hours = Math.ceil((nextAt - now) / 3_600_000);
            throw new Error(`Подарок уже получен. Следующий — через ${hours} ч`);
        }
        const stars = amountStars ??
            GameService.FREE_GIFT_MIN +
                Math.floor(Math.random() * (GameService.FREE_GIFT_MAX - GameService.FREE_GIFT_MIN + 1));
        const amountNano = BigInt(stars) * 1000000000n;
        this.ledger.post({
            id: this.nextTxId("free-gift"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: amountNano },
            ],
            meta: { type: "free_gift", userId: user.id, stars },
        });
        user.lastGiftAt = now;
        return { amountNano, nextAt: now + GameService.FREE_GIFT_COOLDOWN_MS };
    }
    // ---------- Плинко ----------
    plinkoTables() {
        const tables = {};
        for (const rows of ROW_OPTIONS) {
            tables[String(rows)] = { rows, multipliers: multipliers(rows), rtp: actualRtp(rows) };
        }
        return { options: [...ROW_OPTIONS], tables };
    }
    playPlinko(user, amountNano, rowsInput) {
        if (amountNano <= 0n)
            throw new Error("Ставка должна быть больше нуля");
        const rows = assertRows(rowsInput);
        if (this.balances(user).available < amountNano)
            throw new Error("Недостаточно средств");
        const roundId = this.nextTxId("plinko");
        this.ledger.post({
            id: `${roundId}:lock`,
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -amountNano },
                { account: ACCOUNT.userLocked(user.id), delta: amountNano },
            ],
            meta: { type: "plinko", roundId },
        });
        const ctx = this.ctxFor(user, "plinko");
        const path = [];
        for (let i = 0; i < rows; i++) {
            path.push(rollFloatAt(ctx, i) >= 0.5);
        }
        const slot = path.reduce((sum, right) => sum + (right ? 1 : 0), 0);
        const multiplier = multiplierFor(rows, slot);
        const payoutNano = mulFloatFloor(amountNano, multiplier);
        this.ledger.post({
            id: `${roundId}:settle`,
            entries: [
                { account: ACCOUNT.userLocked(user.id), delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: payoutNano },
                { account: ACCOUNT.houseBank, delta: -(payoutNano - amountNano) },
            ],
            meta: { type: "plinko", roundId, slot },
        });
        return { path, slot, multiplier, payoutNano, amountNano, rows };
    }
    // ---------- Кейсы со звёздами ----------
    cases() {
        return CASES.map((def) => ({
            id: def.id,
            name: def.name,
            hint: def.hint,
            priceNano: def.priceNano,
            evNano: caseEv(def),
            rtp: caseRtp(def),
            prizes: def.prizes.map((prize) => ({
                amountNano: prize.amountNano,
                chance: prize.weight / caseWeightTotal(def),
            })),
        }));
    }
    openCase(user, caseId) {
        const def = findCase(caseId);
        if (!def)
            throw new Error("Кейс не найден");
        if (this.balances(user).available < def.priceNano)
            throw new Error("Недостаточно средств");
        const roundId = this.nextTxId("case");
        this.ledger.post({
            id: `${roundId}:lock`,
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -def.priceNano },
                { account: ACCOUNT.userLocked(user.id), delta: def.priceNano },
            ],
            meta: { type: "case", roundId, caseId },
        });
        const ctx = this.ctxFor(user, "case");
        const roll = rollFloatAt(ctx, 0);
        const prize = pickCasePrize(def, roll);
        this.ledger.post({
            id: `${roundId}:settle`,
            entries: [
                { account: ACCOUNT.userLocked(user.id), delta: -def.priceNano },
                { account: ACCOUNT.userAvailable(user.id), delta: prize.amountNano },
                { account: ACCOUNT.houseBank, delta: def.priceNano - prize.amountNano },
            ],
            meta: { type: "case", roundId, caseId },
        });
        return { caseId: def.id, prizeNano: prize.amountNano, priceNano: def.priceNano, rtp: caseRtp(def) };
    }
    /** Монетка: шанс угадать сторону 40%, выплата ×1.9 (RTP 76%). */
    static COIN_MULTIPLIER = 1.9;
    static COIN_WIN_CHANCE = 0.4;
    playCoin(user, amountNano, sideInput) {
        if (amountNano <= 0n)
            throw new Error("Ставка должна быть больше нуля");
        if (sideInput !== "heads" && sideInput !== "tails")
            throw new Error("Неизвестная сторона монеты");
        const side = sideInput;
        if (this.balances(user).available < amountNano)
            throw new Error("Недостаточно средств");
        const roundId = this.nextTxId("coin");
        this.ledger.post({
            id: `${roundId}:lock`,
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -amountNano },
                { account: ACCOUNT.userLocked(user.id), delta: amountNano },
            ],
            meta: { type: "coin", roundId },
        });
        const ctx = this.ctxFor(user, "coin");
        // шанс выигрыша для выбранной стороны — COIN_WIN_CHANCE (40%)
        const win = rollFloatAt(ctx, 0) < GameService.COIN_WIN_CHANCE;
        const landed = win ? side : side === "heads" ? "tails" : "heads";
        const payoutNano = win ? mulFloatFloor(amountNano, GameService.COIN_MULTIPLIER) : 0n;
        this.ledger.post({
            id: `${roundId}:settle`,
            entries: [
                { account: ACCOUNT.userLocked(user.id), delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: payoutNano },
                { account: ACCOUNT.houseBank, delta: -(payoutNano - amountNano) },
            ],
            meta: { type: "coin", roundId, landed },
        });
        return {
            side: landed,
            win,
            multiplier: win ? GameService.COIN_MULTIPLIER : 0,
            payoutNano,
            amountNano,
        };
    }
    // ---------- Общий котёл ----------
    ensurePot(now = Date.now()) {
        if (this.pot && this.pot.endsAt > now)
            return this.pot;
        const serverSeed = newServerSeed();
        const round = {
            id: this.nextTxId("pot"),
            endsAt: now + GameService.POT_ROUND_MS,
            tickets: [{ userId: "house", name: "Дом", count: 1 }],
            serverSeed,
            commitment: commit(serverSeed),
        };
        this.pot = round;
        return round;
    }
    addTickets(round, userId, name, count) {
        const existing = round.tickets.find((t) => t.userId === userId);
        if (existing)
            existing.count += count;
        else
            round.tickets.push({ userId, name, count });
    }
    potState(user, now = Date.now()) {
        const round = this.ensurePot(now);
        const totalTickets = round.tickets.reduce((sum, t) => sum + t.count, 0);
        return {
            roundId: round.id,
            endsAt: round.endsAt,
            secondsLeft: Math.max(0, Math.ceil((round.endsAt - now) / 1000)),
            ticketPriceNano: GameService.POT_TICKET,
            rake: GameService.POT_RAKE,
            totalNano: GameService.POT_TICKET * BigInt(totalTickets),
            totalTickets,
            myTickets: round.tickets.find((t) => t.userId === user.id)?.count ?? 0,
            commitment: round.commitment,
            participants: round.tickets
                .map((t) => ({
                name: t.name,
                count: t.count,
                share: totalTickets > 0 ? t.count / totalTickets : 0,
            }))
                .sort((a, b) => b.count - a.count),
            history: this.potHistory.slice(-5).reverse(),
        };
    }
    buyPotTickets(user, count, now = Date.now()) {
        if (!Number.isInteger(count) || count <= 0 || count > 50) {
            throw new Error("Билетов должно быть от 1 до 50");
        }
        const round = this.ensurePot(now);
        const price = GameService.POT_TICKET * BigInt(count);
        if (this.balances(user).available < price)
            throw new Error("Недостаточно средств");
        this.ledger.post({
            id: this.nextTxId("pot-buy"),
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -price },
                { account: ACCOUNT.houseBank, delta: price },
            ],
            meta: { type: "pot_ticket", roundId: round.id, count },
        });
        this.addTickets(round, user.id, user.name || "Игрок", count);
    }
    /** Закрывает раунд, если время вышло. Возвращает true, если был розыгрыш. */
    settlePotIfDue(now = Date.now()) {
        const round = this.pot;
        if (!round || now < round.endsAt)
            return false;
        const totalTickets = round.tickets.reduce((sum, t) => sum + t.count, 0);
        const players = round.tickets.filter((t) => t.userId !== "house");
        this.pot = null;
        // никто не купил — просто начинаем новый раунд
        if (players.length === 0 || totalTickets === 0) {
            this.ensurePot(now);
            return false;
        }
        const roll = rollFloat({
            serverSeed: round.serverSeed,
            clientSeed: round.id,
            nonce: 0,
            game: "pot",
        });
        let cursor = Math.floor(roll * totalTickets);
        let winner = round.tickets[0];
        for (const ticket of round.tickets) {
            if (cursor < ticket.count) {
                winner = ticket;
                break;
            }
            cursor -= ticket.count;
        }
        const totalNano = GameService.POT_TICKET * BigInt(totalTickets);
        const payoutNano = (totalNano * BigInt(Math.round((1 - GameService.POT_RAKE) * 1000))) / 1000n;
        if (winner.userId !== "house") {
            this.ledger.post({
                id: this.nextTxId("pot-payout"),
                entries: [
                    { account: ACCOUNT.houseBank, delta: -payoutNano },
                    { account: ACCOUNT.userAvailable(winner.userId), delta: payoutNano },
                ],
                meta: { type: "pot_win", roundId: round.id },
            });
        }
        this.potHistory.push({
            roundId: round.id,
            winnerName: winner.userId === "house" ? "Дом" : winner.name,
            payoutNano: winner.userId === "house" ? totalNano.toString() : payoutNano.toString(),
            totalNano: totalNano.toString(),
            at: now,
        });
        this.potHistory = this.potHistory.slice(-20);
        this.ensurePot(now);
        return true;
    }
    potHasRound() {
        return this.pot !== null;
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
