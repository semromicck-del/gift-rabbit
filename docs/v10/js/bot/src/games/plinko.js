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
    // центр 1× (возврат ставки), край ~20×
    8: [19.6, 2, 0.9, 0.3, 1, 0.3, 0.9, 2, 19.6],
    // центр 1×, край ~99×
    10: [98.6, 2.5, 1.2, 0.7, 0.3, 1, 0.3, 0.7, 1.2, 2.5, 98.6],
    // центр 1×, край ~457×
    12: [456.6, 2.5, 1.5, 1.0, 0.6, 0.3, 1, 0.3, 0.6, 1.0, 1.5, 2.5, 456.6],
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
export const CENTER_MULTIPLIER = 1.1;
export function multipliers(rows) {
    const shape = SHAPES[rows];
    if (!shape)
        throw new Error(`Нет таблицы для ${rows} рядов`);
    const probabilities = slotProbabilities(rows);
    const center = Math.floor(rows / 2);
    // центр фиксирован (1.1×), остальные лунки масштабируются под RTP 88%
    const othersEv = shape.reduce((sum, value, index) => (index === center ? sum : sum + value * probabilities[index]), 0);
    const scale = Math.max(0, (TARGET_RTP - CENTER_MULTIPLIER * probabilities[center]) / othersEv);
    return shape.map((value, index) => index === center ? CENTER_MULTIPLIER : Math.max(0.1, Math.round(value * scale * 100) / 100));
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
