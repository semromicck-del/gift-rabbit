/**
 * Инвентарь NFT. Каждый предмет — конечный автомат.
 * Один и тот же предмет физически не может быть в двух местах —
 * это и есть защита от «выиграл, но выдать нечего».
 */
const TRANSITIONS = {
    vaulted: ["reserved", "listed", "in_battle", "withdrawing"],
    reserved: ["vaulted", "sold"],
    listed: ["vaulted", "sold"],
    in_battle: ["vaulted", "sold"],
    withdrawing: ["withdrawn", "vaulted"],
    withdrawn: [],
    sold: [],
};
export class InventoryError extends Error {
}
export class Inventory {
    items = new Map();
    add(item) {
        if (this.items.has(item.id))
            throw new InventoryError(`Предмет ${item.id} уже есть`);
        const stored = { ...item, state: item.state ?? "vaulted", updatedAt: Date.now() };
        this.items.set(item.id, stored);
        return stored;
    }
    get(id) {
        const item = this.items.get(id);
        if (!item)
            throw new InventoryError(`Предмет ${id} не найден`);
        return item;
    }
    transition(id, to, meta) {
        const item = this.get(id);
        if (!TRANSITIONS[item.state].includes(to)) {
            throw new InventoryError(`Недопустимый переход ${item.state} -> ${to} (${id})`);
        }
        item.state = to;
        item.updatedAt = Date.now();
        if (meta?.by !== undefined)
            item.reservedBy = meta.by;
        if (meta?.owner)
            item.owner = meta.owner;
        if (to === "vaulted")
            item.reservedBy = undefined;
        return item;
    }
    /**
     * Атомарный захват одной копии модели под конкретную операцию.
     * Возвращает null, если свободных копий нет — вызывающий код обязан
     * убрать цель из списка, а не «пообещать» её пользователю.
     *
     * excludeOwnerId не даёт зарезервировать предмет самого игрока
     * (нельзя ставить свой подарок, чтобы выиграть его же).
     */
    reserve(model, spinId, options = {}) {
        for (const item of this.items.values()) {
            if (item.state !== "vaulted" || item.model !== model)
                continue;
            if (options.excludeOwnerId && item.owner.id === options.excludeOwnerId)
                continue;
            if (options.houseOnly && item.owner.kind !== "house")
                continue;
            item.state = "reserved";
            item.reservedBy = spinId;
            item.updatedAt = Date.now();
            return item;
        }
        return null;
    }
    release(spinId) {
        const released = [];
        for (const item of this.items.values()) {
            if (item.state === "reserved" && item.reservedBy === spinId) {
                item.state = "vaulted";
                item.reservedBy = undefined;
                item.updatedAt = Date.now();
                released.push(item);
            }
        }
        return released;
    }
    /**
     * Выдача приза победителю. Предмет становится собственностью игрока,
     * но остаётся в вольте — его можно снова поставить или вывести.
     */
    award(itemId, toUserId) {
        return this.transition(itemId, "vaulted", { owner: { kind: "user", id: toUserId } });
    }
    /** Продажа на маркете: предмет уходит из вольта навсегда. */
    sell(itemId, toUserId) {
        return this.transition(itemId, "sold", { owner: { kind: "user", id: toUserId } });
    }
    /**
     * Передача свободного предмета другому владельцу.
     * Нужна для кастодиального выкупа и обмена: предмет остаётся в вольте,
     * меняется только владелец. Занятые/выведенные предметы трогать нельзя.
     */
    transfer(itemId, owner) {
        const item = this.get(itemId);
        if (item.state !== "vaulted") {
            throw new InventoryError(`Предмет ${itemId} сейчас недоступен: ${item.state}`);
        }
        item.owner = owner;
        item.updatedAt = Date.now();
        return item;
    }
    /**
     * Атомарный обмен владельцами двух свободных предметов.
     * Сначала проверяются оба, потом меняются — полу-обмена быть не может.
     */
    swap(firstId, firstOwner, secondId, secondOwner) {
        if (firstId === secondId)
            throw new InventoryError("Нельзя обменять предмет сам с собой");
        const first = this.get(firstId);
        const second = this.get(secondId);
        if (first.state !== "vaulted" || second.state !== "vaulted") {
            throw new InventoryError("Один из предметов сейчас недоступен для обмена");
        }
        first.owner = firstOwner;
        second.owner = secondOwner;
        first.updatedAt = Date.now();
        second.updatedAt = first.updatedAt;
    }
    byState(state) {
        return [...this.items.values()].filter((i) => i.state === state);
    }
    countAvailable(model) {
        let n = 0;
        for (const item of this.items.values()) {
            if (item.state === "vaulted" && item.model === model)
                n++;
        }
        return n;
    }
    /** Модели, доступные для показа в апгрейдере (только реально имеющиеся). */
    availableModels(excludeOwnerId) {
        const acc = new Map();
        for (const item of this.items.values()) {
            if (item.state !== "vaulted")
                continue;
            if (excludeOwnerId && item.owner.id === excludeOwnerId)
                continue;
            const row = acc.get(item.model) ?? { model: item.model, priceNano: item.priceNano, count: 0 };
            row.count++;
            acc.set(item.model, row);
        }
        return [...acc.values()];
    }
    /** Модели, которые есть именно у дома — из них собираются боксы. */
    houseModels() {
        const acc = new Map();
        for (const item of this.items.values()) {
            if (item.state !== "vaulted" || item.owner.kind !== "house")
                continue;
            const row = acc.get(item.model) ?? { model: item.model, priceNano: item.priceNano, count: 0 };
            row.count++;
            acc.set(item.model, row);
        }
        return [...acc.values()];
    }
    toSnapshot() {
        return {
            items: [...this.items.values()].map((item) => ({
                ...item,
                priceNano: item.priceNano.toString(),
            })),
        };
    }
    static fromSnapshot(snapshot) {
        const inventory = new Inventory();
        inventory.loadFrom(snapshot);
        return inventory;
    }
    loadFrom(snapshot) {
        this.items.clear();
        for (const raw of snapshot.items ?? []) {
            this.items.set(raw.id, { ...raw, priceNano: BigInt(raw.priceNano) });
        }
    }
}
