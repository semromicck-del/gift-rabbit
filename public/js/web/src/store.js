/**
 * Состояние мини-аппа поверх общего ядра.
 * Один инстанс GameService на всё приложение; экраны подписываются на изменения.
 */
import { GameService } from "../../bot/src/telegram/service.js";
import { fromNano } from "../../bot/src/core/money.js";
import { telegramUser } from "./telegram.js";
export function fmt(value) {
    return fromNano(value);
}
export function percent(value) {
    return `${(value * 100).toFixed(1)}%`;
}
class GameStore {
    service = new GameService();
    user;
    listeners = new Set();
    history = [];
    lastDice = null;
    lastUpgrade = null;
    notice = null;
    snapshot;
    constructor() {
        const tgUser = telegramUser();
        this.user = this.service.ensureUser(tgUser.id, tgUser.first_name || tgUser.username || "Игрок");
        this.snapshot = this.build();
    }
    build() {
        const balances = this.service.balances(this.user);
        const owned = this.service.ownedItems(this.user);
        const stake = owned.length > 0 ? owned.reduce((a, b) => (a.priceNano < b.priceNano ? a : b)) : null;
        const fairness = this.service.fairness(this.user);
        return {
            name: this.user.name,
            balance: balances.available,
            locked: balances.locked,
            items: this.service.userItems(this.user).map((i) => ({
                id: i.id,
                model: i.model,
                priceNano: i.priceNano,
                state: i.state,
            })),
            targets: this.service.upgradeTargets(this.user),
            stake: stake ? { id: stake.id, model: stake.model, priceNano: stake.priceNano, state: stake.state } : null,
            commitment: fairness.commitment,
            nonce: fairness.nonce,
            history: this.history.slice(-14),
            lastDice: this.lastDice,
            lastUpgrade: this.lastUpgrade,
            notice: this.notice,
        };
    }
    emit() {
        this.snapshot = this.build();
        for (const listener of this.listeners)
            listener();
    }
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    getSnapshot = () => this.snapshot;
    rollDice(amountNano, chance) {
        this.notice = null;
        try {
            const playable = amountNano <= this.snapshot.balance ? amountNano : this.snapshot.balance;
            if (playable <= 0n) {
                this.notice = "Недостаточно средств";
                return;
            }
            const result = this.service.playDice(this.user, playable, chance);
            this.lastDice = result;
            this.lastUpgrade = null;
            this.history.push({ roll: result.roll, win: result.win });
        }
        finally {
            this.emit();
        }
    }
    upgrade(model) {
        this.notice = null;
        const result = this.service.playUpgrade(this.user, model);
        if (result.ok) {
            this.lastUpgrade = {
                win: result.outcome.win,
                chance: result.outcome.chance,
                model: result.outcome.target.model,
                priceNano: result.outcome.target.priceNano,
            };
            this.lastDice = null;
        }
        else {
            this.notice = result.error;
        }
        this.emit();
    }
    reset() {
        this.history = [];
        this.lastDice = null;
        this.lastUpgrade = null;
        this.notice = null;
        this.emit();
    }
}
let store = null;
export function game() {
    if (!store)
        store = new GameStore();
    return store;
}
