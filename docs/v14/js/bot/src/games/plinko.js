/**
 * Плинко. Число рядов выбирает игрок: 8, 10 или 12.
 *
 * Формы таблиц фиксированы, а масштаб считается так, чтобы матожидание
 * было ровно TARGET_RTP. Чтобы поменять маржу — достаточно одной цифры.
 */
export const ROW_OPTIONS = [8, 10, 12];
/** Сколько возвращается игрокам. 0.88 = маржа заведения 12%. */
export const TARGET_RTP = 0.88;
/** Базовые формы выплат по лункам (симметричные), до масштабирования. */
export const SHAPES = {
    8: [32, 4, 1.3, 0.3, 0.2, 0.3, 1.3, 4, 32],
    10: [42, 8, 2, 1.2, 0.5, 0.2, 0.5, 1.2, 2, 8, 42],
    12: [18, 9.2, 3.2, 1.6, 1.2, 0.6, 0.4, 0.6, 1.2, 1.6, 3.2, 9.2, 18],
};
/** Совместимый экспорт: те же формы, что и раньше. */
export const TABLES = SHAPES;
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
    const shape = SHAPES[rows];
    if (!shape)
        throw new Error(`Нет таблицы для ${rows} рядов`);
    const probabilities = slotProbabilities(rows);
    const baseEv = shape.reduce((sum, value, index) => sum + value * probabilities[index], 0);
    const scale = TARGET_RTP / baseEv;
    return shape.map((value) => Math.max(0.1, Math.round(value * scale * 100) / 100));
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
