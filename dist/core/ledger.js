/**
 * Двойная запись. Любая операция — транзакция из проводок, сумма которых РАВНА НУЛЮ.
 * Баланс счёта = сумма всех его проводок. Прямых UPDATE баланса не существует.
 *
 * Это единственная защита от расхождений между играми, маркетом и вольтом.
 */
export const ACCOUNT = {
    userAvailable: (userId) => `user:${userId}:available`,
    userLocked: (userId) => `user:${userId}:locked`,
    houseBank: "house:bank", // банк для выплат в играх
    houseRevenue: "house:revenue", // комиссии, рейк, маржа
    externalDeposit: "external:deposits", // контра-счёт: деньги, вошедшие снаружи
    withdrawalPending: "external:withdrawals-pending", // звёзды, замороженные под заявку на вывод
    externalWithdrawal: "external:withdrawals", // контра-счёт: деньги, ушедшие наружу
};
export class LedgerError extends Error {
}
export class Ledger {
    balances = new Map();
    txs = new Map();
    balance(account) {
        return this.balances.get(account) ?? 0n;
    }
    userBalance(userId) {
        return {
            available: this.balance(ACCOUNT.userAvailable(userId)),
            locked: this.balance(ACCOUNT.userLocked(userId)),
        };
    }
    post(tx) {
        const known = this.txs.get(tx.id);
        if (known)
            return known; // идемпотентность: повтор не применяет проводки второй раз
        if (!tx.id)
            throw new LedgerError("tx.id обязателен");
        if (tx.entries.length === 0)
            throw new LedgerError(`tx ${tx.id}: пустая транзакция`);
        let sum = 0n;
        for (const e of tx.entries)
            sum += e.delta;
        if (sum !== 0n) {
            throw new LedgerError(`tx ${tx.id}: дисбаланс ${sum} (сумма проводок должна быть 0)`);
        }
        // Сначала считаем новые балансы, потом применяем — чтобы не оставить полу-применённую транзакцию
        const next = new Map();
        for (const e of tx.entries) {
            const before = next.get(e.account) ?? this.balance(e.account);
            const after = before + e.delta;
            if (e.account.startsWith("user:") && after < 0n) {
                throw new LedgerError(`tx ${tx.id}: отрицательный баланс на ${e.account}`);
            }
            next.set(e.account, after);
        }
        for (const [account, value] of next)
            this.balances.set(account, value);
        const stored = { ...tx, at: tx.at ?? Date.now() };
        this.txs.set(tx.id, stored);
        return stored;
    }
    /** Проводка «пользователь -> дом» (проигрыш ставки, комиссия). */
    chargeUser(userId, amount, to = ACCOUNT.houseBank, meta) {
        if (amount <= 0n)
            throw new LedgerError("amount должен быть > 0");
        this.post({
            id: `charge:${userId}:${Date.now()}:${Math.random().toString(36).slice(2)}`,
            entries: [
                { account: ACCOUNT.userAvailable(userId), delta: -amount },
                { account: to, delta: amount },
            ],
            meta,
        });
    }
    /** Проверка инварианта: сумма всех счетов в системе всегда 0. */
    isBalanced() {
        let sum = 0n;
        for (const v of this.balances.values())
            sum += v;
        return sum === 0n;
    }
    snapshot() {
        const out = {};
        for (const [k, v] of this.balances)
            out[k] = v.toString();
        return out;
    }
    txCount() {
        return this.txs.size;
    }
    assertZeroSum() {
        let sum = 0n;
        for (const v of this.balances.values())
            sum += v;
        if (sum !== 0n)
            throw new LedgerError(`Леджер не сходится: ${sum}`);
    }
    /** Снимок для сохранения на диск. BigInt -> строка. */
    toSnapshot() {
        const balances = {};
        for (const [account, value] of this.balances)
            balances[account] = value.toString();
        // храним только последние id — чтобы не раздувать файл и не терять идемпотентность
        const txIds = [...this.txs.keys()].slice(-500);
        return { balances, txIds };
    }
    static fromSnapshot(snapshot) {
        const ledger = new Ledger();
        ledger.loadFrom(snapshot);
        return ledger;
    }
    /** Загрузить состояние в текущий экземпляр (нужно для восстановления сервиса). */
    loadFrom(snapshot) {
        this.balances.clear();
        this.txs.clear();
        for (const [account, value] of Object.entries(snapshot.balances ?? {})) {
            this.balances.set(account, BigInt(value));
        }
        for (const id of snapshot.txIds ?? []) {
            this.txs.set(id, { id, entries: [] });
        }
    }
}
