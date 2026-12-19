/**
 * Кейсы: ящик с фиксированной ценой и списком призов.
 *
 * Призы делятся на проигрышные (меньше цены), возврат (равно цене)
 * и выигрышные (больше цены). Шанс каждого приза задаётся весом.
 *
 * Сейчас один кейс — «Звёздный» за 50 GRAM:
 *   7 проигрышных (15, 20, 25, 30, 35, 40, 45) — вес 9 каждый
 *   1 возврат (50) — вес 9
 *   4 выигрышных (100, 200, 300, 400) — вес 1 каждый
 * Матожидание ≈ 43.95 GRAM при цене 50 → RTP ≈ 87.9%, маржа дома ≈ 12.1%.
 */
import { format, toNano } from "../core/money.js";
const G = 1000000000n;
export const CASES = [
    {
        id: "star-50",
        name: "Звёздный",
        hint: "12 призов · от 15 до 400 GRAM",
        priceNano: 50n * G,
        prizes: [
            { amountNano: 15n * G, weight: 9 },
            { amountNano: 20n * G, weight: 9 },
            { amountNano: 25n * G, weight: 9 },
            { amountNano: 30n * G, weight: 9 },
            { amountNano: 35n * G, weight: 9 },
            { amountNano: 40n * G, weight: 9 },
            { amountNano: 45n * G, weight: 9 },
            { amountNano: 50n * G, weight: 9 },
            { amountNano: 100n * G, weight: 1 },
            { amountNano: 200n * G, weight: 1 },
            { amountNano: 300n * G, weight: 1 },
            { amountNano: 400n * G, weight: 1 },
        ],
    },
];
export function findCase(id) {
    return CASES.find((item) => item.id === id);
}
export function caseWeightTotal(def) {
    return def.prizes.reduce((sum, prize) => sum + prize.weight, 0);
}
/** Матожидание выплаты: сколько в среднем возвращается за одно открытие. */
export function caseEv(def) {
    const total = BigInt(caseWeightTotal(def));
    const weighted = def.prizes.reduce((sum, prize) => sum + prize.amountNano * BigInt(prize.weight), 0n);
    return weighted / total;
}
/** RTP кейса: доля цены, которая возвращается игрокам. */
export function caseRtp(def) {
    return Number(caseEv(def)) / Number(def.priceNano);
}
/** Выбор приза по взвешенному случайному числу roll ∈ [0, 1). */
export function pickCasePrize(def, roll) {
    const total = caseWeightTotal(def);
    let cursor = roll * total;
    for (const prize of def.prizes) {
        if (cursor < prize.weight)
            return prize;
        cursor -= prize.weight;
    }
    return def.prizes[def.prizes.length - 1];
}
/** Подпись приза для показа игроку. */
export function prizeLabel(prize) {
    return `${format(prize.amountNano)} GRAM`;
}
export { toNano };
