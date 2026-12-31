/**
 * Прикладной сервис бота: связывает Telegram-пользователя с леджером,
 * инвентарём и играми. Никакой сети — всё тестируется напрямую.
 */
import { ACCOUNT, Ledger } from "../core/ledger.js";
import { Inventory } from "../core/inventory.js";
import { NANO, toNano, mulFloatFloor } from "../core/money.js";
import { commit, newServerSeed, rollFloat, rollFloatAt } from "../core/rng.js";
import { playDiceRound } from "../engine/diceEngine.js";
import { runUpgrade } from "../engine/upgradeEngine.js";
import { BOXES, boxPrice, buildPool, drawModel, poolChances, poolEv } from "../games/boxes.js";
import { ROW_OPTIONS, actualRtp, assertRows, multiplierFor, multipliers } from "../games/plinko.js";
import { CASES, caseEv, caseRtp, caseWeightTotal, findCase, pickCasePrize } from "../games/cases.js";
import { statusForSpent } from "../core/status.js";
import { Address } from "@ton/core";
const DEMO_DEPOSIT = toNano("10");
const STARTER_MODEL = "basic";
const STARTER_PRICE = toNano("8");
export class GameService {
    ledger = new Ledger();
    inventory = new Inventory();
    users = new Map();
    txCounter = 0;
    pot = null;
    potHistory = [];
    winFeed = [];
    businessConnections = new Map();
    nftSellOrders = new Map();
    starsDeposits = new Map();
    tonDeposits = new Map();
    withdrawals = [];
    static POT_TICKET = 10n * 1000000000n;
    static POT_RAKE = 0.07;
    static POT_ROUND_MS = 40_000;
    /** Минимум участников раунда с учётом служебного билета дома. */
    static POT_MIN_PARTICIPANTS = 3;
    static POT_HOUSE_COLOR = "#FFC93C";
    static POT_USER_COLORS = [
        "#5CE1E6",
        "#B79CFF",
        "#FF8A65",
        "#7EE0A1",
        "#FF7FB2",
        "#7FA8FF",
        "#D4E157",
        "#C98BFF",
        "#4DD0B1",
        "#FFA07A",
        "#9AD0FF",
        "#E6A8FF",
    ];
    static GIFT_SELL_RATE_BPS = 7500;
    static WITHDRAW_MIN_STARS = 2000;
    static WITHDRAW_COOLDOWN_MS = 24 * 60 * 60 * 1000;
    static WITHDRAW_DEFAULT_STARS_PER_TON = 200;
    static WITHDRAW_THANKS = "Спасибо, что выбрали нас, новых побед!";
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
            winFeed: this.winFeed,
            businessConnections: [...this.businessConnections.values()],
            nftSellOrders: [...this.nftSellOrders.values()],
            starsDeposits: [...this.starsDeposits.values()],
            tonDeposits: [...this.tonDeposits.values()],
            withdrawals: [...this.withdrawals],
        };
    }
    static fromSnapshot(snapshot) {
        const service = new GameService({ seedVault: false });
        service.users = new Map(snapshot.users.map((user) => [user.telegramId, { ...user, spentNano: user.spentNano ?? "0" }]));
        service.txCounter = snapshot.txCounter ?? 0;
        service.ledger.loadFrom(snapshot.ledger);
        service.inventory.loadFrom(snapshot.inventory);
        service.pot = snapshot.pot ?? null;
        service.potHistory = snapshot.potHistory ?? [];
        service.winFeed = snapshot.winFeed ?? [];
        service.businessConnections = new Map((snapshot.businessConnections ?? []).map((connection) => [connection.id, connection]));
        service.nftSellOrders = new Map((snapshot.nftSellOrders ?? []).map((order) => [order.id, order]));
        service.starsDeposits = new Map((snapshot.starsDeposits ?? []).map((deposit) => [deposit.id, deposit]));
        service.tonDeposits = new Map((snapshot.tonDeposits ?? []).map((deposit) => [deposit.id, deposit]));
        service.withdrawals = snapshot.withdrawals ?? [];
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
            spentNano: "0",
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
    recordSpend(user, amountNano) {
        if (amountNano <= 0n)
            return;
        const current = BigInt(user.spentNano ?? "0");
        user.spentNano = (current + amountNano).toString();
    }
    /** Последние чистые выигрыши для live-ленты. Новые — первыми. */
    recentWins(limit = 20) {
        const take = Math.min(50, Math.max(0, Math.floor(limit)));
        if (take === 0)
            return [];
        return this.winFeed.slice(-take).reverse();
    }
    recordWin(id, name, game, amountNano, telegramId, at = Date.now()) {
        if (amountNano <= 0n)
            return;
        this.winFeed.push({
            id,
            name: name || "Игрок",
            game,
            amountNano: amountNano.toString(),
            at,
            telegramId,
        });
        if (this.winFeed.length > 40) {
            this.winFeed.splice(0, this.winFeed.length - 40);
        }
    }
    statusInfo(user) {
        return statusForSpent(BigInt(user.spentNano ?? "0"));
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
        const roundId = this.nextTxId("dice");
        const result = playDiceRound({
            ledger: this.ledger,
            userId: user.id,
            amountNano,
            chance,
            ctx: this.ctxFor(user, "dice"),
            roundId,
        });
        this.recordSpend(user, amountNano);
        if (result.win && result.payoutNano > amountNano) {
            this.recordWin(roundId, user.name, "dice", result.payoutNano - amountNano, user.telegramId);
        }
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
    static FREE_GIFT_MIN = 10;
    static FREE_GIFT_MAX = 50;
    giftInfo(user, now = Date.now()) {
        const last = user.lastGiftAt ?? 0;
        const nextAt = last > 0 ? last + GameService.FREE_GIFT_COOLDOWN_MS : null;
        const bonus = this.statusInfo(user).dailyBonusStars;
        return {
            nextAt: nextAt && nextAt > now ? nextAt : null,
            min: GameService.FREE_GIFT_MIN + bonus,
            max: GameService.FREE_GIFT_MAX + bonus,
            bonus,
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
        const bonus = this.statusInfo(user).dailyBonusStars;
        const baseStars = amountStars ??
            GameService.FREE_GIFT_MIN +
                Math.floor(Math.random() * (GameService.FREE_GIFT_MAX - GameService.FREE_GIFT_MIN + 1));
        const stars = baseStars + bonus;
        const amountNano = BigInt(stars) * 1000000000n;
        this.ledger.post({
            id: this.nextTxId("free-gift"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: amountNano },
            ],
            meta: { type: "free_gift", userId: user.id, stars, baseStars, bonusStars: bonus },
        });
        user.lastGiftAt = now;
        return { amountNano, nextAt: now + GameService.FREE_GIFT_COOLDOWN_MS };
    }
    // ---------- Бонус за 100 тапов по зайцу ----------
    static RABBIT_TAP_REWARD_STARS = 50;
    claimRabbitTapBonus(user) {
        if (user.rabbitTapRewardGiven) {
            throw new Error("Бонус за 100 тапов уже получен");
        }
        const stars = GameService.RABBIT_TAP_REWARD_STARS;
        const amountNano = BigInt(stars) * 1000000000n;
        this.ledger.post({
            id: this.nextTxId("rabbit-tap"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: amountNano },
            ],
            meta: { type: "rabbit_tap", userId: user.id, stars },
        });
        user.rabbitTapRewardGiven = true;
        return { amountNano };
    }
    // ---------- Подарок за приглашённых друзей ----------
    static FRIEND_GIFT_STARS = 150;
    static FRIEND_GIFT_FRIENDS = 2;
    static FRIEND_JOIN_REWARD_STARS = 50;
    invitedFriends(telegramId) {
        return [...this.users.values()]
            .filter((candidate) => candidate.invitedBy === telegramId)
            .sort((a, b) => (a.friendJoinedAt ?? 0) - (b.friendJoinedAt ?? 0));
    }
    friendGiftInfo(user, now = Date.now()) {
        const bonus = this.statusInfo(user).dailyBonusStars;
        const friends = this.invitedFriends(user.telegramId);
        const used = new Set(user.friendGiftClaims ?? []);
        const claimed = user.friendGiftClaimed === true || used.size >= GameService.FRIEND_GIFT_FRIENDS;
        if (claimed) {
            return {
                remaining: 0,
                required: GameService.FRIEND_GIFT_FRIENDS,
                canClaim: false,
                claimed: true,
                min: GameService.FRIEND_GIFT_STARS,
                max: GameService.FRIEND_GIFT_STARS,
                bonus,
                nextFriend: null,
            };
        }
        const availableFriends = friends.filter((friend) => friend.friendJoinedAt !== undefined &&
            !used.has(friend.telegramId) &&
            now - friend.friendJoinedAt >= GameService.FRIEND_GIFT_FRIENDS * 60 * 60 * 1000);
        const available = availableFriends.length;
        const stillToClaim = Math.max(0, GameService.FRIEND_GIFT_FRIENDS - available);
        return {
            remaining: friends.length < GameService.FRIEND_GIFT_FRIENDS ? GameService.FRIEND_GIFT_FRIENDS - friends.length : stillToClaim,
            required: GameService.FRIEND_GIFT_FRIENDS,
            canClaim: available >= GameService.FRIEND_GIFT_FRIENDS,
            claimed: false,
            min: GameService.FRIEND_GIFT_STARS,
            max: GameService.FRIEND_GIFT_STARS,
            bonus,
            nextFriend: availableFriends[0] ? { telegramId: availableFriends[0].telegramId, name: availableFriends[0].name } : null,
        };
    }
    claimFriendGift(user, now = Date.now(), amountStars) {
        if (user.friendGiftClaimed) {
            throw new Error("Подарок за друзей уже получен");
        }
        const friends = this.invitedFriends(user.telegramId);
        const used = new Set();
        if (user.friendGiftClaims) {
            for (const value of user.friendGiftClaims)
                used.add(value);
        }
        const candidates = friends.filter((candidate) => !used.has(candidate.telegramId) &&
            candidate.friendJoinedAt !== undefined &&
            now - candidate.friendJoinedAt >= GameService.FRIEND_GIFT_FRIENDS * 60 * 60 * 1000);
        if (candidates.length < GameService.FRIEND_GIFT_FRIENDS) {
            throw new Error("Нужны два друга, которые уже вошли в бота");
        }
        if (used.size >= GameService.FRIEND_GIFT_FRIENDS) {
            throw new Error("Подарки за двух друзей уже получены");
        }
        const friend = candidates[0];
        if ((friend.friendJoinedAt ?? now) > now - GameService.FRIEND_GIFT_FRIENDS * 60 * 60 * 1000) {
            throw new Error("Друг ещё не провёл в боте один час. Возвращайся позже");
        }
        const bonus = 0;
        const stars = GameService.FRIEND_GIFT_STARS;
        const amountNano = BigInt(stars) * 1000000000n;
        this.ledger.post({
            id: this.nextTxId("friend-gift"),
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(user.id), delta: amountNano },
            ],
            meta: {
                type: "friend_gift",
                userId: user.id,
                friendId: friend.telegramId,
                stars,
                baseStars: stars,
                bonusStars: bonus,
            },
        });
        const claimedFriends = new Set(user.friendGiftClaims ?? []);
        for (const candidate of candidates)
            claimedFriends.add(candidate.telegramId);
        user.friendGiftClaims = [...claimedFriends];
        user.friendGiftClaimed = true;
        user.lastFriendGiftFor = friend.telegramId;
        return { amountNano, friendId: friend.telegramId };
    }
    /** Сообщить сервису, что друг вошёл в бота по реферальной ссылке. */
    registerFriendJoin(inviterId, friendId, name, now = Date.now()) {
        const friend = this.ensureUser(friendId, name);
        if (friendId === inviterId)
            return friend;
        if (friend.invitedBy !== undefined)
            return friend;
        const inviter = this.users.get(inviterId) ?? this.ensureUser(inviterId, "Игрок");
        friend.invitedBy = inviterId;
        friend.friendJoinedAt = now;
        if (!friend.friendJoinRewardGiven) {
            const amountNano = BigInt(GameService.FRIEND_JOIN_REWARD_STARS) * 1000000000n;
            this.ledger.post({
                id: this.nextTxId("friend-join"),
                entries: [
                    { account: ACCOUNT.externalDeposit, delta: -amountNano },
                    { account: ACCOUNT.userAvailable(friend.id), delta: amountNano },
                ],
                meta: { type: "friend_join", userId: friend.id, inviterId, stars: GameService.FRIEND_JOIN_REWARD_STARS },
            });
            friend.friendJoinRewardGiven = true;
        }
        return friend;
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
        this.recordSpend(user, amountNano);
        if (payoutNano > amountNano) {
            this.recordWin(roundId, user.name, "plinko", payoutNano - amountNano, user.telegramId);
        }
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
        this.recordSpend(user, def.priceNano);
        if (prize.amountNano > def.priceNano) {
            this.recordWin(roundId, user.name, "case", prize.amountNano - def.priceNano, user.telegramId);
        }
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
        this.recordSpend(user, amountNano);
        if (win && payoutNano > amountNano) {
            this.recordWin(roundId, user.name, "coin", payoutNano - amountNano, user.telegramId);
        }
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
            tickets: [{ userId: "house", name: "Дом", count: 1, color: GameService.POT_HOUSE_COLOR }],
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
        this.ensurePotColors(round);
    }
    /** Каждому участнику раунда — свой цвет для полосы и кружка в списке. */
    ensurePotColors(round) {
        const used = new Set();
        for (const ticket of round.tickets) {
            if (ticket.userId === "house") {
                ticket.color = GameService.POT_HOUSE_COLOR;
                used.add(ticket.color);
            }
            else if (ticket.color) {
                used.add(ticket.color);
            }
        }
        for (const ticket of round.tickets) {
            if (ticket.userId === "house" || ticket.color)
                continue;
            let color = GameService.POT_USER_COLORS.find((candidate) => !used.has(candidate));
            if (!color) {
                // Если игроков больше, чем цветов в палитре, генерируем оттенок
                // с золотым шагом и не даём ему совпасть с уже занятым.
                let hue = Math.round((used.size * 137.508) % 360);
                for (let attempt = 0; attempt < 360; attempt += 1) {
                    const candidate = `hsl(${hue} 74% 64%)`;
                    if (!used.has(candidate)) {
                        color = candidate;
                        break;
                    }
                    hue = (hue + 17) % 360;
                }
            }
            if (!color)
                color = "#9AD0FF";
            ticket.color = color;
            used.add(color);
        }
    }
    potState(user, now = Date.now()) {
        const round = this.ensurePot(now);
        this.ensurePotColors(round);
        const totalTickets = round.tickets.reduce((sum, t) => sum + t.count, 0);
        // В порог входят все активные участники, включая служебный билет дома.
        const participants = round.tickets.filter((t) => t.count > 0).length;
        return {
            roundId: round.id,
            endsAt: round.endsAt,
            secondsLeft: Math.max(0, Math.ceil((round.endsAt - now) / 1000)),
            ticketPriceNano: GameService.POT_TICKET,
            rake: GameService.POT_RAKE,
            totalNano: GameService.POT_TICKET * BigInt(totalTickets),
            totalTickets,
            players: participants,
            minPlayers: GameService.POT_MIN_PARTICIPANTS,
            myTickets: round.tickets.find((t) => t.userId === user.id)?.count ?? 0,
            commitment: round.commitment,
            participants: round.tickets
                .map((t) => ({
                name: t.name,
                count: t.count,
                share: totalTickets > 0 ? t.count / totalTickets : 0,
                color: t.color ?? GameService.POT_HOUSE_COLOR,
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
        const activeParticipants = () => round.tickets.filter((t) => t.count > 0).length;
        const beforeParticipants = activeParticipants();
        const beforeCounts = new Map(round.tickets.map((t) => [t.userId, t.count]));
        const previousBuyerCount = beforeCounts.get(user.id) ?? 0;
        this.ledger.post({
            id: this.nextTxId("pot-buy"),
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -price },
                { account: ACCOUNT.houseBank, delta: price },
            ],
            meta: { type: "pot_ticket", roundId: round.id, count },
        });
        this.addTickets(round, user.id, user.name || "Игрок", count);
        this.recordSpend(user, price);
        const afterParticipants = activeParticipants();
        // Раунд не должен закрываться, пока участников меньше трёх с учётом дома.
        // Каждому новому участнику до набора минимума даём полные 40 секунд.
        if (afterParticipants > beforeParticipants && afterParticipants <= GameService.POT_MIN_PARTICIPANTS) {
            round.endsAt = now + GameService.POT_ROUND_MS;
        }
        const buyer = round.tickets.find((t) => t.userId === user.id);
        const buyerTickets = buyer?.count ?? 0;
        if (buyerTickets <= 1)
            return [];
        return round.tickets
            .filter((ticket) => {
            if (ticket.userId === "house" || ticket.userId === user.id || ticket.count <= 0)
                return false;
            if (!ticket.userId.startsWith("tg:"))
                return false;
            // Уведомляем только тех, кого покупатель реально обошёл этим действием.
            return ticket.count < buyerTickets && previousBuyerCount <= ticket.count;
        })
            .map((ticket) => ({
            telegramId: Number(ticket.userId.slice(3)),
            recipientName: ticket.name,
            recipientTickets: ticket.count,
            buyerName: user.name || "Игрок",
            buyerTickets,
        }))
            .filter((notice) => Number.isSafeInteger(notice.telegramId) && notice.telegramId > 0);
    }
    /** Закрывает раунд, если время вышло. Возвращает true, если раунд был обработан (розыгрыш или возврат). */
    settlePotIfDue(now = Date.now()) {
        const round = this.pot;
        if (!round || now < round.endsAt)
            return false;
        const totalTickets = round.tickets.reduce((sum, t) => sum + t.count, 0);
        const activeParticipants = round.tickets.filter((t) => t.count > 0).length;
        const humans = round.tickets.filter((t) => t.userId !== "house" && t.count > 0);
        this.pot = null;
        // никто не купил — просто начинаем новый раунд
        if (humans.length === 0 || totalTickets === 0) {
            this.ensurePot(now);
            return false;
        }
        // Минимум 3 участника с учётом служебного билета дома:
        // раунд с одним живым игроком отменяется, билеты возвращаются.
        if (activeParticipants < GameService.POT_MIN_PARTICIPANTS) {
            for (const player of humans) {
                const refund = GameService.POT_TICKET * BigInt(player.count);
                this.ledger.post({
                    id: this.nextTxId("pot-refund"),
                    entries: [
                        { account: ACCOUNT.houseBank, delta: -refund },
                        { account: ACCOUNT.userAvailable(player.userId), delta: refund },
                    ],
                    meta: { type: "pot_refund", roundId: round.id, count: player.count },
                });
            }
            this.ensurePot(now);
            return true;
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
            const ownCost = GameService.POT_TICKET * BigInt(winner.count);
            const winnerTelegramId = winner.userId.startsWith("tg:") ? Number(winner.userId.slice(3)) : 0;
            if (payoutNano > ownCost &&
                Number.isSafeInteger(winnerTelegramId) &&
                winnerTelegramId > 0) {
                this.recordWin(round.id, winner.name, "pot", payoutNano - ownCost, winnerTelegramId, now);
            }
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
        this.recordSpend(user, price);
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
    /** Витрина бота: реально доступные подарки для обмена. */
    giftMarket() {
        const groups = new Map();
        for (const item of this.inventory.byState("vaulted")) {
            if (item.owner.kind !== "house")
                continue;
            const key = `${item.model}\u0000${item.priceNano.toString()}`;
            const existing = groups.get(key);
            if (existing)
                existing.count += 1;
            else
                groups.set(key, { id: item.id, model: item.model, priceNano: item.priceNano, count: 1 });
        }
        const stock = [...groups.values()].sort((a, b) => a.priceNano < b.priceNano ? -1 : a.priceNano > b.priceNano ? 1 : a.model.localeCompare(b.model));
        return { sellRateBps: GameService.GIFT_SELL_RATE_BPS, stock };
    }
    // ---------- Telegram Stars депозит ----------
    static MAX_STARS_DEPOSIT = 10_000;
    static MAX_TON_DEPOSIT_STARS = 10_000;
    static TON_DEPOSIT_TTL_MS = 60 * 60 * 1000;
    createStarsDeposit(user, stars, now = Date.now()) {
        if (!Number.isInteger(stars) || stars < 1 || stars > GameService.MAX_STARS_DEPOSIT) {
            throw new Error(`Сумма должна быть от 1 до ${GameService.MAX_STARS_DEPOSIT} ⭐`);
        }
        const invoice = {
            id: this.nextTxId("deposit"),
            userId: user.id,
            telegramId: user.telegramId,
            stars,
            status: "pending",
            createdAt: now,
        };
        this.starsDeposits.set(invoice.id, invoice);
        return invoice;
    }
    failStarsDeposit(id, now = Date.now()) {
        const invoice = this.starsDeposits.get(id);
        if (!invoice)
            return null;
        if (invoice.status === "pending") {
            invoice.status = "failed";
            invoice.paidAt = now;
        }
        return invoice;
    }
    starsDepositById(id) {
        return this.starsDeposits.get(id) ?? null;
    }
    starsDepositForUser(user, id) {
        const invoice = this.starsDeposits.get(id);
        return invoice && invoice.telegramId === user.telegramId ? invoice : null;
    }
    markStarsDepositPaid(id, chargeId, now = Date.now()) {
        const invoice = this.starsDeposits.get(id);
        if (!invoice)
            throw new Error("Счёт на пополнение не найден");
        if (invoice.status === "paid")
            return invoice;
        if (invoice.status === "failed")
            throw new Error("Счёт на пополнение отменён");
        const amountNano = BigInt(invoice.stars) * NANO;
        this.ledger.post({
            id: `stars-deposit:${invoice.id}`,
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(invoice.userId), delta: amountNano },
            ],
            meta: {
                type: "stars_deposit",
                invoiceId: invoice.id,
                userId: invoice.userId,
                stars: invoice.stars,
                chargeId,
            },
        });
        invoice.status = "paid";
        invoice.paidAt = now;
        invoice.chargeId = chargeId;
        return invoice;
    }
    // ---------- TON-депозит ----------
    createTonDeposit(user, stars, starsPerTon, now = Date.now()) {
        if (!Number.isInteger(stars) || stars < 1 || stars > GameService.MAX_TON_DEPOSIT_STARS) {
            throw new Error(`Сумма должна быть от 1 до ${GameService.MAX_TON_DEPOSIT_STARS} ⭐`);
        }
        if (!Number.isInteger(starsPerTon) || starsPerTon <= 0) {
            throw new Error("Не задан курс TON");
        }
        const id = this.nextTxId("ton-deposit");
        const amountNano = (BigInt(stars) * NANO + BigInt(starsPerTon) - 1n) / BigInt(starsPerTon);
        const deposit = {
            id,
            userId: user.id,
            telegramId: user.telegramId,
            stars,
            amountNano: amountNano.toString(),
            comment: `RG:${id}`,
            status: "pending",
            createdAt: now,
            expiresAt: now + GameService.TON_DEPOSIT_TTL_MS,
        };
        this.tonDeposits.set(deposit.id, deposit);
        return deposit;
    }
    failTonDeposit(id, now = Date.now()) {
        const deposit = this.tonDeposits.get(id);
        if (!deposit)
            return null;
        if (deposit.status === "pending") {
            deposit.status = "failed";
            deposit.paidAt = now;
        }
        return deposit;
    }
    tonDepositById(id) {
        return this.tonDeposits.get(id) ?? null;
    }
    tonDepositForUser(user, id) {
        const deposit = this.tonDeposits.get(id);
        return deposit && deposit.telegramId === user.telegramId ? deposit : null;
    }
    tonDepositByComment(comment) {
        for (const deposit of this.tonDeposits.values()) {
            if (deposit.comment === comment)
                return deposit;
        }
        return null;
    }
    markTonDepositPaid(id, txHash, now = Date.now(), source) {
        const deposit = this.tonDeposits.get(id);
        if (!deposit)
            throw new Error("Заявка на TON-пополнение не найдена");
        if (deposit.status === "paid")
            return deposit;
        if (deposit.status === "failed")
            throw new Error("Заявка на TON-пополнение отменена");
        const amountNano = BigInt(deposit.stars) * NANO;
        this.ledger.post({
            id: `ton-deposit:${deposit.id}`,
            entries: [
                { account: ACCOUNT.externalDeposit, delta: -amountNano },
                { account: ACCOUNT.userAvailable(deposit.userId), delta: amountNano },
            ],
            meta: {
                type: "ton_deposit",
                invoiceId: deposit.id,
                userId: deposit.userId,
                stars: deposit.stars,
                txHash,
                expectedAmountNano: deposit.amountNano,
                source: source ?? "",
            },
        });
        deposit.status = "paid";
        deposit.paidAt = now;
        deposit.txHash = txHash;
        deposit.source = source;
        return deposit;
    }
    // ---------- Вывод средств ----------
    createWithdrawal(user, stars, addressInput, starsPerTon = GameService.WITHDRAW_DEFAULT_STARS_PER_TON, now = Date.now()) {
        if (!Number.isInteger(stars) || stars < GameService.WITHDRAW_MIN_STARS) {
            throw new Error(`Минимальная сумма вывода — ${GameService.WITHDRAW_MIN_STARS} ⭐`);
        }
        const rate = Math.round(starsPerTon);
        if (!Number.isFinite(rate) || rate <= 0)
            throw new Error("Курс TON не настроен");
        const address = addressInput.trim();
        if (!address)
            throw new Error("Укажи TON-адрес");
        try {
            Address.parse(address);
        }
        catch {
            throw new Error("Некорректный TON-адрес");
        }
        if (this.withdrawals.some((request) => request.userId === user.id && request.status === "pending")) {
            throw new Error("Уже есть заявка на вывод. Дождись её обработки.");
        }
        const lastPaid = this.withdrawals
            .filter((request) => request.userId === user.id && request.status === "paid")
            .sort((a, b) => (b.processedAt ?? b.createdAt) - (a.processedAt ?? a.createdAt))[0];
        if (lastPaid && now - (lastPaid.processedAt ?? lastPaid.createdAt) < GameService.WITHDRAW_COOLDOWN_MS) {
            throw new Error("Вывод доступен раз в 24 часа");
        }
        const amountNano = BigInt(stars) * NANO;
        if (this.balances(user).available < amountNano) {
            throw new Error("Недостаточно звёзд для вывода");
        }
        const tonNano = amountNano / BigInt(rate);
        if (tonNano <= 0n)
            throw new Error("Сумма к выплате слишком мала");
        const request = {
            id: this.nextTxId("withdraw"),
            userId: user.id,
            telegramId: user.telegramId,
            name: user.name || "Игрок",
            stars,
            address,
            starsPerTon: rate,
            tonNano: tonNano.toString(),
            status: "pending",
            createdAt: now,
            adminMessage: GameService.WITHDRAW_THANKS,
        };
        this.ledger.post({
            id: `${request.id}:reserve`,
            entries: [
                { account: ACCOUNT.userAvailable(user.id), delta: -amountNano },
                { account: ACCOUNT.withdrawalPending, delta: amountNano },
            ],
            meta: {
                type: "withdrawal_request",
                requestId: request.id,
                userId: user.id,
                stars,
                address,
            },
        });
        this.withdrawals.push(request);
        return request;
    }
    userWithdrawals(user) {
        return this.withdrawals
            .filter((request) => request.userId === user.id)
            .sort((a, b) => b.createdAt - a.createdAt);
    }
    pendingWithdrawals() {
        return this.withdrawals
            .filter((request) => request.status === "pending")
            .sort((a, b) => a.createdAt - b.createdAt);
    }
    withdrawalById(id) {
        return this.withdrawals.find((request) => request.id === id) ?? null;
    }
    setWithdrawalMessage(id, message) {
        const request = this.withdrawalById(id);
        if (!request)
            throw new Error("Заявка на вывод не найдена");
        if (request.status !== "pending")
            throw new Error("Заявка уже обработана");
        request.adminMessage = message.trim() || GameService.WITHDRAW_THANKS;
        return request;
    }
    markWithdrawalPaid(id, txHashInput = "", now = Date.now()) {
        const request = this.withdrawalById(id);
        if (!request)
            throw new Error("Заявка на вывод не найдена");
        if (request.status === "paid")
            return request;
        if (request.status === "rejected")
            throw new Error("Заявка уже отклонена");
        const txHash = txHashInput.trim();
        const amountNano = BigInt(request.stars) * NANO;
        this.ledger.post({
            id: `${request.id}:paid`,
            entries: [
                { account: ACCOUNT.withdrawalPending, delta: -amountNano },
                { account: ACCOUNT.externalWithdrawal, delta: amountNano },
            ],
            meta: { type: "withdrawal_paid", requestId: request.id, userId: request.userId, txHash },
        });
        request.status = "paid";
        request.processedAt = now;
        if (txHash)
            request.txHash = txHash;
        return request;
    }
    rejectWithdrawal(id, reason = "", now = Date.now()) {
        const request = this.withdrawalById(id);
        if (!request)
            throw new Error("Заявка на вывод не найдена");
        if (request.status === "paid")
            throw new Error("Заявка уже оплачена");
        if (request.status === "rejected")
            return request;
        const normalizedReason = reason.trim();
        if (!normalizedReason)
            throw new Error("Укажи причину отклонения");
        const amountNano = BigInt(request.stars) * NANO;
        this.ledger.post({
            id: `${request.id}:refund`,
            entries: [
                { account: ACCOUNT.withdrawalPending, delta: -amountNano },
                { account: ACCOUNT.userAvailable(request.userId), delta: amountNano },
            ],
            meta: { type: "withdrawal_rejected", requestId: request.id, userId: request.userId, reason: normalizedReason },
        });
        request.status = "rejected";
        request.processedAt = now;
        request.rejectReason = normalizedReason;
        return request;
    }
    // ---------- Telegram Business и выкуп реальных NFT ----------
    upsertBusinessConnection(connection) {
        this.businessConnections.set(connection.id, connection);
    }
    activeBusinessConnection() {
        const active = [...this.businessConnections.values()].filter((connection) => connection.isEnabled && connection.rights.canViewGiftsAndStars);
        active.sort((a, b) => {
            const transferDiff = Number(b.rights.canTransferAndUpgradeGifts) - Number(a.rights.canTransferAndUpgradeGifts);
            return transferDiff || b.updatedAt - a.updatedAt;
        });
        return active[0] ?? null;
    }
    expireNftSellQuotes(now = Date.now()) {
        for (const order of this.nftSellOrders.values()) {
            if (order.status === "quoted" && order.expiresAt !== null && order.expiresAt <= now) {
                order.status = "expired";
                order.updatedAt = now;
            }
        }
    }
    /** Активная заявка на продажу конкретного подарка (если есть). */
    activeNftSellOrder(user, giftName, now = Date.now()) {
        this.expireNftSellQuotes(now);
        const orders = [...this.nftSellOrders.values()].filter((order) => order.userId === user.id &&
            order.giftName === giftName &&
            (order.status === "quoted" || order.status === "awaiting_transfer"));
        orders.sort((a, b) => Number(b.status === "awaiting_transfer") - Number(a.status === "awaiting_transfer") || b.updatedAt - a.updatedAt);
        return orders[0] ?? null;
    }
    pendingNftSellOrders() {
        return [...this.nftSellOrders.values()].filter((order) => order.status === "awaiting_transfer");
    }
    latestNftSellOrder(user, giftName, now = Date.now()) {
        this.expireNftSellQuotes(now);
        const orders = [...this.nftSellOrders.values()].filter((order) => order.userId === user.id && order.giftName === giftName);
        orders.sort((a, b) => b.updatedAt - a.updatedAt);
        return orders[0] ?? null;
    }
    allNftSellOrders() {
        return [...this.nftSellOrders.values()];
    }
    createNftSellQuote(input, now = Date.now()) {
        if (!Number.isFinite(input.marketStars) || input.marketStars <= 0) {
            throw new Error("Не удалось определить рыночную цену подарка");
        }
        if (!Number.isFinite(input.payoutStars) || input.payoutStars <= 0) {
            throw new Error("Цена выкупа слишком мала");
        }
        this.expireNftSellQuotes(now);
        for (const existing of this.nftSellOrders.values()) {
            if (existing.userId !== input.user.id || existing.giftName !== input.giftName)
                continue;
            if (existing.status === "awaiting_transfer") {
                throw new Error("Этот подарок уже ждёт перевода. Переведи его и нажми «Проверить».");
            }
            if (existing.status === "quoted") {
                existing.status = "cancelled";
                existing.updatedAt = now;
            }
        }
        const order = {
            id: this.nextTxId("nft-sell"),
            userId: input.user.id,
            telegramId: input.user.telegramId,
            giftName: input.giftName,
            title: input.title,
            baseName: input.baseName,
            number: input.number,
            model: input.model,
            sourceCurrency: input.sourceCurrency,
            sourceAmount: input.sourceAmount,
            sourceMarket: input.sourceMarket,
            sourceAt: input.sourceAt,
            starsPerTon: input.starsPerTon,
            marketStars: input.marketStars,
            payoutStars: input.payoutStars,
            payoutNano: (BigInt(input.payoutStars) * 1000000000n).toString(),
            status: "quoted",
            createdAt: now,
            updatedAt: now,
            expiresAt: now + input.ttlMs,
        };
        this.nftSellOrders.set(order.id, order);
        return order;
    }
    confirmNftSell(user, giftName, now = Date.now()) {
        this.expireNftSellQuotes(now);
        const order = [...this.nftSellOrders.values()]
            .filter((candidate) => candidate.userId === user.id && candidate.giftName === giftName && candidate.status === "quoted")
            .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (!order)
            throw new Error("Котировка истекла — открой продажу заново");
        order.status = "awaiting_transfer";
        order.confirmedAt = now;
        order.updatedAt = now;
        order.expiresAt = null;
        return order;
    }
    completeNftSell(orderId, now = Date.now()) {
        const order = this.nftSellOrders.get(orderId);
        if (!order)
            throw new Error("Заявка на продажу не найдена");
        if (order.status === "completed")
            return order;
        if (order.status !== "awaiting_transfer")
            throw new Error("Подарок ещё не подтверждён к передаче");
        const payoutNano = BigInt(order.payoutNano);
        this.ledger.post({
            id: `nft-buyback:${order.id}`,
            entries: [
                { account: ACCOUNT.houseBank, delta: -payoutNano },
                { account: ACCOUNT.userAvailable(order.userId), delta: payoutNano },
            ],
            meta: {
                type: "nft_buyback",
                orderId: order.id,
                giftName: order.giftName,
                payoutStars: order.payoutStars,
                payoutNano: order.payoutNano,
                marketStars: order.marketStars,
                sourceCurrency: order.sourceCurrency,
                sourceAmount: order.sourceAmount,
                sourceMarket: order.sourceMarket,
            },
        });
        order.status = "completed";
        order.completedAt = now;
        order.updatedAt = now;
        order.txId = `nft-buyback:${order.id}`;
        return order;
    }
    /** Выкуп подарка ботом: 75% оценки, подарок переходит в сток дома. */
    sellGift(user, itemId) {
        const item = this.inventory.get(itemId);
        if (item.owner.kind !== "user" || item.owner.id !== user.id) {
            throw new Error("Это не твой подарок");
        }
        if (item.state !== "vaulted") {
            throw new Error("Подарок сейчас недоступен для продажи");
        }
        const receivedNano = (item.priceNano * BigInt(GameService.GIFT_SELL_RATE_BPS)) / 10000n;
        this.ledger.post({
            id: this.nextTxId("gift-buyback"),
            entries: [
                { account: ACCOUNT.houseBank, delta: -receivedNano },
                { account: ACCOUNT.userAvailable(user.id), delta: receivedNano },
            ],
            meta: {
                type: "gift_buyback",
                userId: user.id,
                itemId: item.id,
                model: item.model,
                priceNano: item.priceNano.toString(),
                receivedNano: receivedNano.toString(),
                rateBps: GameService.GIFT_SELL_RATE_BPS,
            },
        });
        this.inventory.transfer(item.id, { kind: "house", id: "house" });
        return {
            itemId: item.id,
            model: item.model,
            priceNano: item.priceNano,
            receivedNano,
            sellRateBps: GameService.GIFT_SELL_RATE_BPS,
        };
    }
    /**
     * Обмен подарка на подарок бота. Оба оцениваются по полной стоимости;
     * игрок доплачивает разницу. Целевой подарок не может быть дешевле.
     */
    exchangeGift(user, itemId, targetId) {
        if (itemId === targetId)
            throw new Error("Выбери другой подарок");
        const item = this.inventory.get(itemId);
        if (item.owner.kind !== "user" || item.owner.id !== user.id) {
            throw new Error("Это не твой подарок");
        }
        if (item.state !== "vaulted") {
            throw new Error("Подарок сейчас недоступен для обмена");
        }
        const target = this.inventory.get(targetId);
        if (target.owner.kind !== "house")
            throw new Error("Этот подарок не из стока бота");
        if (target.state !== "vaulted")
            throw new Error("Подарок бота уже недоступен");
        if (target.priceNano < item.priceNano) {
            throw new Error("Обменять можно только на подарок не дешевле твоего");
        }
        const differenceNano = target.priceNano - item.priceNano;
        if (differenceNano > 0n && this.balances(user).available < differenceNano) {
            throw new Error("Недостаточно звёзд для доплаты");
        }
        if (differenceNano > 0n) {
            this.ledger.post({
                id: this.nextTxId("gift-exchange"),
                entries: [
                    { account: ACCOUNT.userAvailable(user.id), delta: -differenceNano },
                    { account: ACCOUNT.houseBank, delta: differenceNano },
                ],
                meta: {
                    type: "gift_exchange",
                    userId: user.id,
                    itemId: item.id,
                    targetId: target.id,
                    differenceNano: differenceNano.toString(),
                },
            });
        }
        this.inventory.swap(item.id, { kind: "house", id: "house" }, target.id, { kind: "user", id: user.id });
        if (differenceNano > 0n)
            this.recordSpend(user, differenceNano);
        return {
            itemId: item.id,
            itemModel: item.model,
            itemPriceNano: item.priceNano,
            targetId: target.id,
            targetModel: target.model,
            targetPriceNano: target.priceNano,
            differenceNano,
        };
    }
    userItems(user) {
        return [...this.inventory.byState("vaulted"), ...this.inventory.byState("sold")].filter((i) => i.owner.kind === "user" && i.owner.id === user.id);
    }
    fairness(user) {
        return { commitment: user.commitment, nonce: user.nonce };
    }
}
