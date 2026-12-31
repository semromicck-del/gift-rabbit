/**
 * Состояние мини-аппа. Игра считается на сервере:
 * клиент только отправляет действия и рисует ответ.
 */
import { fromNano } from "../../bot/src/core/money.js";
import { telegram, telegramUser } from "./telegram.js";
const API_BASE = globalThis.__API_BASE__ ?? "";
export function fmt(value) {
    return fromNano(value);
}
export function percent(value) {
    return `${(value * 100).toFixed(1)}%`;
}
const empty = () => ({
    ready: false,
    busy: false,
    error: null,
    name: telegramUser().first_name || "Игрок",
    balance: 0n,
    locked: 0n,
    items: [],
    targets: [],
    stake: null,
    giftMarket: null,
    status: null,
    nftGifts: [],
    nftGiftsStatus: "idle",
    nftGiftsError: null,
    nftGiftsLoadedAt: null,
    nftGiftsIncomplete: false,
    nftGiftPrices: {},
    nftGiftPricesStatus: "idle",
    nftGiftPricesError: null,
    nftGiftPricesLoadedAt: null,
    commitment: "",
    nonce: 0,
    cases: [],
    lastCase: null,
    pot: null,
    plinko: null,
    lastPlinko: null,
    lastCoin: null,
    history: [],
    lastDice: null,
    lastUpgrade: null,
    gift: null,
    rabbitTapRewardGiven: false,
    friendGift: null,
});
class GameStore {
    listeners = new Set();
    history = [];
    snapshot = empty();
    authHeaders() {
        const initData = telegram().initData;
        if (initData)
            return { "x-init-data": initData };
        const dev = new URLSearchParams(location.search).has("dev");
        return dev ? { "x-dev-user": "1" } : {};
    }
    clearError() {
        if (this.snapshot.error)
            this.patch({ error: null });
    }
    emit() {
        for (const listener of this.listeners)
            listener();
    }
    patch(patch) {
        this.snapshot = { ...this.snapshot, ...patch };
        this.emit();
    }
    applyState(state) {
        this.snapshot = {
            ...this.snapshot,
            ready: true,
            name: state.name,
            balance: BigInt(state.balance),
            locked: BigInt(state.locked),
            items: state.items.map((i) => ({ ...i, priceNano: BigInt(i.priceNano) })),
            targets: state.targets.map((t) => ({ ...t, priceNano: BigInt(t.priceNano) })),
            stake: state.stake ? { ...state.stake, priceNano: BigInt(state.stake.priceNano), state: "vaulted" } : null,
            commitment: state.commitment,
            nonce: state.nonce,
            gift: state.gift ? { ...state.gift, bonus: state.gift.bonus ?? 0 } : null,
            rabbitTapRewardGiven: state.rabbitTapRewardGiven ?? false,
            friendGift: state.friendGift ?? null,
            status: state.status
                ? {
                    ...state.status,
                    spentNano: BigInt(state.status.spentNano),
                    next: state.status.next
                        ? {
                            ...state.status.next,
                            fromNano: BigInt(state.status.next.fromNano),
                            remainingNano: BigInt(state.status.next.remainingNano),
                        }
                        : null,
                }
                : this.snapshot.status,
            giftMarket: state.giftMarket
                ? {
                    sellRateBps: state.giftMarket.sellRateBps,
                    stock: state.giftMarket.stock.map((item) => ({ ...item, priceNano: BigInt(item.priceNano) })),
                }
                : this.snapshot.giftMarket,
            history: this.history.slice(-14),
            error: null,
        };
        this.emit();
    }
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    getSnapshot = () => this.snapshot;
    async request(path, body) {
        const response = await fetch(`${API_BASE}${path}`, {
            method: body === undefined ? "GET" : "POST",
            headers: { "content-type": "application/json", ...this.authHeaders() },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(data.error ?? `Ошибка ${response.status}`);
        }
        return data;
    }
    async init() {
        this.patch({ busy: true });
        try {
            const [state, plinko, cases] = await Promise.all([
                this.request("/api/state"),
                this.request("/api/plinko").catch(() => null),
                this.request("/api/cases").catch(() => ({ cases: [] })),
            ]);
            this.patch({
                plinko,
                cases: cases.cases.map((item) => ({
                    id: item.id,
                    name: item.name,
                    hint: item.hint,
                    priceNano: BigInt(item.priceNano),
                    evNano: BigInt(item.evNano),
                    rtp: item.rtp,
                    prizes: item.prizes.map((prize) => ({ amountNano: BigInt(prize.amountNano), chance: prize.chance })),
                })),
            });
            this.applyState(state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async fetchLiveWins() {
        const data = await this.request("/api/wins");
        return (data.wins ?? []).map((win) => ({ ...win, amountNano: BigInt(win.amountNano) }));
    }
    mapWithdrawal(data) {
        return { ...data, tonNano: BigInt(data.tonNano) };
    }
    mapWithdrawalInfo(data) {
        return {
            minStars: data.minStars,
            cooldownMs: data.cooldownMs,
            starsPerTon: data.starsPerTon,
            requests: data.requests.map((request) => this.mapWithdrawal(request)),
        };
    }
    async loadWithdrawals() {
        const data = await this.request("/api/withdrawals");
        return this.mapWithdrawalInfo(data);
    }
    async createWithdrawal(stars, address) {
        const data = await this.request("/api/withdrawals", { stars, address });
        if (data.state)
            this.applyState(data.state);
        return {
            request: this.mapWithdrawal(data.request),
            info: this.mapWithdrawalInfo({
                minStars: data.minStars,
                cooldownMs: data.cooldownMs,
                starsPerTon: data.starsPerTon,
                requests: data.requests,
            }),
        };
    }
    async loadNftGifts(force = false) {
        const snapshot = this.snapshot;
        if (snapshot.nftGiftsStatus === "loading")
            return;
        if (!force &&
            snapshot.nftGiftsStatus === "ready" &&
            snapshot.nftGiftsLoadedAt &&
            Date.now() - snapshot.nftGiftsLoadedAt < 60_000) {
            return;
        }
        this.patch({ nftGiftsStatus: "loading", nftGiftsError: null });
        try {
            const data = await this.request(`/api/nft-gifts${force ? "?refresh=1" : ""}`);
            this.patch({
                nftGifts: Array.isArray(data.gifts) ? data.gifts : [],
                nftGiftsStatus: "ready",
                nftGiftsError: null,
                nftGiftsLoadedAt: Date.now(),
                nftGiftsIncomplete: Boolean(data.incomplete),
            });
        }
        catch (error) {
            this.patch({
                nftGiftsStatus: "error",
                nftGiftsError: error instanceof Error ? error.message : String(error),
                nftGiftsLoadedAt: null,
            });
        }
    }
    async loadNftGiftPrices(force = false) {
        const snapshot = this.snapshot;
        if (snapshot.nftGiftPricesStatus === "loading")
            return;
        if (snapshot.nftGiftsStatus !== "ready")
            return;
        if (!force &&
            snapshot.nftGiftPricesStatus === "ready" &&
            snapshot.nftGiftPricesLoadedAt &&
            Date.now() - snapshot.nftGiftPricesLoadedAt < 120_000) {
            return;
        }
        if (!snapshot.nftGifts.some((gift) => !gift.isBlockchain)) {
            this.patch({
                nftGiftPrices: {},
                nftGiftPricesStatus: "ready",
                nftGiftPricesError: null,
                nftGiftPricesLoadedAt: Date.now(),
            });
            return;
        }
        this.patch({ nftGiftPricesStatus: "loading", nftGiftPricesError: null });
        try {
            const data = await this.request("/api/nft-gifts/prices");
            this.patch({
                nftGiftPrices: data.prices && typeof data.prices === "object" ? data.prices : {},
                nftGiftPricesStatus: "ready",
                nftGiftPricesError: null,
                nftGiftPricesLoadedAt: Date.now(),
            });
        }
        catch (error) {
            this.patch({
                nftGiftPricesStatus: "error",
                nftGiftPricesError: error instanceof Error ? error.message : String(error),
            });
        }
    }
    nftSellOrderView(order) {
        return { ...order, payoutNano: BigInt(order.payoutNano) };
    }
    async nftSellQuote(giftName) {
        const data = await this.request("/api/nft-sell/quote", { giftName });
        const order = this.nftSellOrderView(data.order);
        this.patch({
            nftGiftPrices: {
                ...this.snapshot.nftGiftPrices,
                [order.giftName]: {
                    stars: order.payoutStars,
                    ton: order.payoutStars / order.starsPerTon,
                },
            },
        });
        return { order, business: data.business };
    }
    async nftSellConfirm(giftName) {
        const data = await this.request("/api/nft-sell/confirm", { giftName });
        return { order: this.nftSellOrderView(data.order), business: data.business };
    }
    async createStarsDeposit(stars) {
        return this.request("/api/deposit/stars/invoice", { stars });
    }
    async tonDepositConfig() {
        return this.request("/api/deposit/ton/config");
    }
    async createTonDeposit(stars) {
        return this.request("/api/deposit/ton/intent", { stars });
    }
    async tonDepositStatus(invoiceId) {
        const data = await this.request(`/api/deposit/ton/status?invoiceId=${encodeURIComponent(invoiceId)}`);
        if (data.state)
            this.applyState(data.state);
        return {
            invoiceId: data.invoiceId,
            stars: data.stars,
            amountNano: data.amountNano,
            status: data.status,
        };
    }
    async starsDepositStatus(invoiceId) {
        const data = await this.request(`/api/deposit/stars/status?invoiceId=${encodeURIComponent(invoiceId)}`);
        if (data.state)
            this.applyState(data.state);
        return { invoiceId: data.invoiceId, stars: data.stars, status: data.status };
    }
    async nftSellCheck(giftName) {
        const data = await this.request("/api/nft-sell/check", {
            giftName,
        });
        const order = this.nftSellOrderView(data.order);
        if (data.state)
            this.applyState(data.state);
        if (order.status === "completed") {
            this.patch({
                nftGifts: this.snapshot.nftGifts.filter((gift) => gift.name !== order.giftName),
            });
        }
        return { order, business: data.business, completed: order.status === "completed" };
    }
    async rollDice(amountNano, chance) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/dice", {
                amount: amountNano.toString(),
                chance,
            });
            const result = { ...data.result, payoutNano: BigInt(data.result.payoutNano), amountNano: BigInt(data.result.amountNano) };
            this.history.push({ roll: result.roll, win: result.win });
            this.snapshot = { ...this.snapshot, lastDice: result, lastUpgrade: null };
            this.applyState(data.state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async upgrade(model) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/upgrade", { model });
            this.snapshot = {
                ...this.snapshot,
                lastUpgrade: { ...data.result, priceNano: BigInt(data.result.priceNano) },
                lastDice: null,
            };
            this.applyState(data.state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async claimRabbitTapBonus() {
        if (this.snapshot.busy)
            return null;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/gifts/rabbit-tap", {});
            this.applyState(data.state);
            this.snapshot = { ...this.snapshot, lastUpgrade: null };
            return { amountNano: BigInt(data.result.amountNano) };
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
            return null;
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async claimFriendGift() {
        if (this.snapshot.busy)
            return null;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/gifts/friend", {});
            this.applyState(data.state);
            this.snapshot = { ...this.snapshot, lastUpgrade: null };
            return { amountNano: BigInt(data.result.amountNano) };
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
            return null;
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async claimGift() {
        if (this.snapshot.busy)
            return null;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/gift", {});
            this.applyState(data.state);
            this.snapshot = { ...this.snapshot, lastUpgrade: null };
            return { amountNano: BigInt(data.result.amountNano) };
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
            return null;
        }
        finally {
            this.patch({ busy: false });
        }
    }
    applyPot(data) {
        this.snapshot = {
            ...this.snapshot,
            pot: {
                roundId: data.roundId,
                endsAt: data.endsAt,
                secondsLeft: data.secondsLeft,
                ticketPriceNano: BigInt(data.ticketPriceNano),
                rake: data.rake,
                totalNano: BigInt(data.totalNano),
                totalTickets: data.totalTickets,
                players: data.players,
                minPlayers: data.minPlayers,
                myTickets: data.myTickets,
                commitment: data.commitment,
                participants: data.participants,
                history: data.history,
            },
        };
        this.emit();
    }
    async loadPot() {
        try {
            const data = await this.request("/api/pot");
            this.applyPot(data);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
    }
    async buyPot(count) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/pot/buy", { count });
            this.applyState(data.state);
            this.applyPot(data.pot);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async playPlinko(amountNano, rows) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/plinko", { amount: amountNano.toString(), rows });
            this.snapshot = {
                ...this.snapshot,
                lastPlinko: {
                    ...data.result,
                    payoutNano: BigInt(data.result.payoutNano),
                    amountNano: BigInt(data.result.amountNano),
                },
            };
            this.applyState(data.state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async playCoin(amountNano, side) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/coin", { amount: amountNano.toString(), side });
            this.snapshot = {
                ...this.snapshot,
                lastCoin: {
                    ...data.result,
                    payoutNano: BigInt(data.result.payoutNano),
                    amountNano: BigInt(data.result.amountNano),
                },
            };
            this.applyState(data.state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async openCase(caseId) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/cases/open", { caseId });
            this.snapshot = {
                ...this.snapshot,
                lastCase: {
                    caseId: data.result.caseId,
                    prizeNano: BigInt(data.result.prizeNano),
                    priceNano: BigInt(data.result.priceNano),
                    rtp: data.result.rtp,
                },
            };
            this.applyState(data.state);
        }
        catch (error) {
            this.patch({ error: error instanceof Error ? error.message : String(error) });
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async sellGift(itemId) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/gifts/sell", { itemId });
            this.applyState(data.state);
        }
        catch (error) {
            // Шит обмена показывает ошибку сам; глобальный тост за оверлеем не нужен.
            throw error instanceof Error ? error : new Error(String(error));
        }
        finally {
            this.patch({ busy: false });
        }
    }
    async exchangeGift(itemId, targetId) {
        if (this.snapshot.busy)
            return;
        this.patch({ busy: true, error: null });
        try {
            const data = await this.request("/api/gifts/exchange", { itemId, targetId });
            this.applyState(data.state);
        }
        catch (error) {
            // Шит обмена показывает ошибку сам; глобальный тост за оверлеем не нужен.
            throw error instanceof Error ? error : new Error(String(error));
        }
        finally {
            this.patch({ busy: false });
        }
    }
    reset() {
        this.history = [];
        this.snapshot = { ...this.snapshot, lastDice: null, lastUpgrade: null, history: [] };
        this.emit();
    }
}
let store = null;
export function game() {
    if (!store)
        store = new GameStore();
    return store;
}
