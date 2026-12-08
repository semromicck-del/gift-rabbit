/**
 * Плинко. Три уровня риска, у каждого своё число рядов и своя таблица
 * множителей. Все три таблицы дают RTP ровно 95%.
 */
export const RTP = 0.95;
/** Число рядов у каждого риска. Лунок всегда на одну больше. */
export const ROWS = {
    low: 8,
    medium: 12,
    high: 16,
};
/** Таблицы множителей по лункам (симметричные). */
export const TABLES = {
    low: [5.2, 1.6, 1.2, 1, 0.4, 1, 1.2, 1.6, 5.2],
    medium: [18, 9.2, 3.2, 1.6, 1.2, 0.6, 0.4, 0.6, 1.2, 1.6, 3.2, 9.2, 18],
    high: [61, 24.4, 12.8, 6.6, 3.8, 1.8, 0.6, 0.4, 0.2, 0.4, 0.6, 1.8, 3.8, 6.6, 12.8, 24.4, 61],
};
export function slotCount(risk) {
    return ROWS[risk] + 1;
}
/** Биномиальное распределение: шанс попасть в лунку k из n рядов. */
export function slotProbabilities(risk) {
    const rows = ROWS[risk];
    const probabilities = [];
    for (let k = 0; k <= rows; k++) {
        probabilities.push(binomial(rows, k) / 2 ** rows);
    }
    return probabilities;
}
function binomial(n, k) {
    let result = 1;
    for (let i = 1; i <= k; i++) {
        result = (result * (n - k + i)) / i;
    }
    return result;
}
export function multipliers(risk) {
    return TABLES[risk];
}
/** Фактический RTP таблицы — считаем, а не верим на слово. */
export function actualRtp(risk) {
    const probabilities = slotProbabilities(risk);
    return TABLES[risk].reduce((sum, value, index) => sum + value * probabilities[index], 0);
}
/** Лунка по последовательности шагов: влево = false, вправо = true. */
export function slotFromPath(path) {
    return path.reduce((slot, right) => slot + (right ? 1 : 0), 0);
}
export function multiplierFor(risk, slot) {
    const table = TABLES[risk];
    return table[Math.min(Math.max(slot, 0), table.length - 1)];
}
