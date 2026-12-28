/**
 * Кейсы: ящик с фиксированной ценой и списком призов.
 *
 * Призы делятся на проигрышные (меньше цены), возврат (равно цене)
 * и выигрышные (больше цены). Шанс каждого приза задаётся весом.
 *
 * Семь кейсов: 25, 50, 100, 250, 500, 750 и 1000 ⭐. Во всех 12 призов:
 *   8 «частых» с весом 9 и 4 «редких» с весом 1, RTP ≈ 88%.
 *   7 проигрышных (15, 20, 25, 30, 35, 40, 45) — вес 9 каждый
 *   1 возврат (50) — вес 9
 *   4 выигрышных (100, 200, 300, 400) — вес 1 каждый
 * Матожидание ≈ 43.95 ⭐ при цене 50 → RTP ≈ 87.9%, маржа дома ≈ 12.1%.
 */
import { format, toNano } from "../core/money.js";
const G = 1000000000n;
export const CASES = [
    {
        id: "spark-25",
        name: "Бомж",
        hint: "12 призов · от 7 до 200 ⭐",
        priceNano: 25n * G,
        prizes: [
            { amountNano: 7n * G, weight: 9 },
            { amountNano: 10n * G, weight: 9 },
            { amountNano: 13n * G, weight: 9 },
            { amountNano: 15n * G, weight: 9 },
            { amountNano: 18n * G, weight: 9 },
            { amountNano: 20n * G, weight: 9 },
            { amountNano: 23n * G, weight: 9 },
            { amountNano: 25n * G, weight: 9 },
            { amountNano: 50n * G, weight: 1 },
            { amountNano: 100n * G, weight: 1 },
            { amountNano: 150n * G, weight: 1 },
            { amountNano: 200n * G, weight: 1 },
        ],
    },
    {
        id: "star-50",
        name: "Школьник",
        hint: "12 призов · от 15 до 400 ⭐",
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
    {
        id: "comet-100",
        name: "Алмаз",
        hint: "12 призов · от 30 до 800 ⭐",
        priceNano: 100n * G,
        prizes: [
            { amountNano: 30n * G, weight: 9 },
            { amountNano: 40n * G, weight: 9 },
            { amountNano: 50n * G, weight: 9 },
            { amountNano: 60n * G, weight: 9 },
            { amountNano: 70n * G, weight: 9 },
            { amountNano: 80n * G, weight: 9 },
            { amountNano: 90n * G, weight: 9 },
            { amountNano: 100n * G, weight: 9 },
            { amountNano: 200n * G, weight: 1 },
            { amountNano: 400n * G, weight: 1 },
            { amountNano: 600n * G, weight: 1 },
            { amountNano: 800n * G, weight: 1 },
        ],
    },
    {
        id: "nebula-250",
        name: "Богатый Кролик",
        hint: "12 призов · от 75 до 2000 ⭐",
        priceNano: 250n * G,
        prizes: [
            { amountNano: 75n * G, weight: 9 },
            { amountNano: 100n * G, weight: 9 },
            { amountNano: 125n * G, weight: 9 },
            { amountNano: 150n * G, weight: 9 },
            { amountNano: 175n * G, weight: 9 },
            { amountNano: 200n * G, weight: 9 },
            { amountNano: 225n * G, weight: 9 },
            { amountNano: 250n * G, weight: 9 },
            { amountNano: 500n * G, weight: 1 },
            { amountNano: 1000n * G, weight: 1 },
            { amountNano: 1500n * G, weight: 1 },
            { amountNano: 2000n * G, weight: 1 },
        ],
    },
    {
        id: "galaxy-500",
        name: "Батя",
        hint: "12 призов · от 150 до 4000 ⭐",
        priceNano: 500n * G,
        prizes: [
            { amountNano: 150n * G, weight: 9 },
            { amountNano: 200n * G, weight: 9 },
            { amountNano: 250n * G, weight: 9 },
            { amountNano: 300n * G, weight: 9 },
            { amountNano: 350n * G, weight: 9 },
            { amountNano: 400n * G, weight: 9 },
            { amountNano: 450n * G, weight: 9 },
            { amountNano: 500n * G, weight: 9 },
            { amountNano: 1000n * G, weight: 1 },
            { amountNano: 2000n * G, weight: 1 },
            { amountNano: 3000n * G, weight: 1 },
            { amountNano: 4000n * G, weight: 1 },
        ],
    },
    {
        id: "supernova-750",
        name: "Император",
        hint: "12 призов · от 225 до 6000 ⭐",
        priceNano: 750n * G,
        prizes: [
            { amountNano: 225n * G, weight: 9 },
            { amountNano: 300n * G, weight: 9 },
            { amountNano: 375n * G, weight: 9 },
            { amountNano: 450n * G, weight: 9 },
            { amountNano: 525n * G, weight: 9 },
            { amountNano: 600n * G, weight: 9 },
            { amountNano: 675n * G, weight: 9 },
            { amountNano: 750n * G, weight: 9 },
            { amountNano: 1500n * G, weight: 1 },
            { amountNano: 3000n * G, weight: 1 },
            { amountNano: 4500n * G, weight: 1 },
            { amountNano: 6000n * G, weight: 1 },
        ],
    },
    {
        id: "legend-1000",
        name: "Кроличья Нора",
        hint: "12 призов · от 300 до 8000 ⭐",
        priceNano: 1000n * G,
        prizes: [
            { amountNano: 300n * G, weight: 9 },
            { amountNano: 400n * G, weight: 9 },
            { amountNano: 500n * G, weight: 9 },
            { amountNano: 600n * G, weight: 9 },
            { amountNano: 700n * G, weight: 9 },
            { amountNano: 800n * G, weight: 9 },
            { amountNano: 900n * G, weight: 9 },
            { amountNano: 1000n * G, weight: 9 },
            { amountNano: 2000n * G, weight: 1 },
            { amountNano: 4000n * G, weight: 1 },
            { amountNano: 6000n * G, weight: 1 },
            { amountNano: 8000n * G, weight: 1 },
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
    return format(prize.amountNano);
}
export { toNano };
