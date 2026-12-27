/**
 * Плинко. Число рядов выбирает игрок: 8, 12 или 16.
 *
 * Коэффициенты по лункам заданы таблицами 1-в-1 (как в референсе)
 * и не масштабируются автоматически. RTP считается по фактическим выплатам.
 */
export const ROW_OPTIONS = [8, 12, 16];
/** Таблицы выплат по лункам, слева направо. Симметричные. */
export const TABLES = {
    8: [5.2, 1.6, 1.2, 0.8, 0.4, 0.8, 1.2, 1.6, 5.2],
    12: [10, 9.2, 3.2, 1.6, 1.2, 0.6, 0.4, 0.6, 1.2, 1.6, 3.2, 9.2, 10],
    16: [61, 24.4, 12.8, 6.6, 3.8, 1.8, 0.6, 0.4, 0.2, 0.4, 0.6, 1.8, 3.8, 6.6, 12.8, 24.4, 61],
};
export function isRows(value) {
    return ROW_OPTIONS.includes(value);
}
export function assertRows(value) {
    if (!isRows(value))
        throw new Error(`Недоступное число рядов: ${value}`);
    return value;
}
export function slotCount(rows) {
    return rows + 1;
}
export function multipliers(rows) {
    const table = TABLES[rows];
    if (!table)
        throw new Error(`Нет таблицы для ${rows} рядов`);
    return [...table];
}
/** Биномиальное распределение: шанс попасть в лунку k из n рядов. */
export function slotProbabilities(rows) {
    const result = [];
    for (let k = 0; k <= rows; k++)
        result.push(binomial(rows, k) / 2 ** rows);
    return result;
}
function binomial(n, k) {
    let result = 1;
    for (let i = 1; i <= k; i++)
        result = (result * (n - k + i)) / i;
    return result;
}
/** Фактический RTP таблицы — считаем, а не верим на слово. */
export function actualRtp(rows) {
    const probabilities = slotProbabilities(rows);
    return multipliers(rows).reduce((sum, value, index) => sum + value * probabilities[index], 0);
}
/** Лунка по последовательности шагов: влево = false, вправо = true. */
export function slotFromPath(path) {
    return path.reduce((slot, right) => slot + (right ? 1 : 0), 0);
}
export function multiplierFor(rows, slot) {
    const table = multipliers(rows);
    return table[Math.min(Math.max(slot, 0), table.length - 1)];
}
