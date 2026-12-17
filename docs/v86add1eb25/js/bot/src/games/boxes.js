/**
 * Боксы: набор моделей с весами. Цена считается от матожидания,
 * поэтому маржа дома гарантирована формулой, а не ручной настройкой.
 */
export const BOXES = [
    {
        id: "burrow",
        name: "Кроличья нора",
        hint: "сокровища в норе",
        image: "boxes/burrow.webp",
        weights: { cat: 55, bear: 30, rare: 15 },
        markup: 0.88,
    },
    {
        id: "starter",
        name: "Новичок",
        hint: "первые подарки",
        weights: { cat: 85, bear: 14, rare: 1 },
        markup: 0.88,
    },
    {
        id: "hunter",
        name: "Охотник",
        hint: "шанс на редкий",
        weights: { cat: 40, bear: 45, rare: 15 },
        markup: 0.88,
    },
    {
        id: "whale",
        name: "Кит",
        hint: "только дорогие",
        weights: { bear: 70, rare: 30 },
        markup: 0.9,
    },
];
const GRAM = 1000000000n;
/** Оставляем в пуле только то, что реально лежит в вольте, и нормируем веса. */
export function buildPool(def, house) {
    const byModel = new Map(house.map((row) => [row.model, row]));
    const pool = [];
    for (const [model, weight] of Object.entries(def.weights)) {
        const stock = byModel.get(model);
        if (!stock || stock.count <= 0)
            continue;
        pool.push({ model, weight, priceNano: stock.priceNano });
    }
    return pool;
}
/** Матожидание содержимого в нано-GRAM (дробное). */
export function poolEv(pool) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    if (total <= 0)
        return 0;
    const weighted = pool.reduce((sum, entry) => sum + entry.weight * Number(entry.priceNano), 0);
    return weighted / total;
}
/** Цена бокса: EV / markup, округлённая вверх до целого GRAM. */
export function boxPrice(def, house) {
    const pool = buildPool(def, house);
    if (pool.length === 0)
        return null;
    const ev = poolEv(pool);
    const raw = ev / def.markup;
    const grams = Math.ceil(raw / Number(GRAM));
    return BigInt(grams) * GRAM;
}
/** Выбор модели по равномерному числу [0,1). */
export function drawModel(pool, roll) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    let cursor = roll * total;
    for (const entry of pool) {
        cursor -= entry.weight;
        if (cursor < 0)
            return entry.model;
    }
    return pool[pool.length - 1].model;
}
/** Шансы по моделям для показа игроку. */
export function poolChances(pool) {
    const total = pool.reduce((sum, entry) => sum + entry.weight, 0);
    if (total <= 0)
        return [];
    return pool.map((entry) => ({
        model: entry.model,
        chance: entry.weight / total,
        priceNano: entry.priceNano,
    }));
}
