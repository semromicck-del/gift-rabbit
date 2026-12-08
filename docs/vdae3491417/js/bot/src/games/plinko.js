/**
 * Плинко: шарик падает по пирамиде, на каждом ряду равный шанс уйти
 * влево или вправо. Итог — номер лунки, для неё свой множитель.
 *
 * Множители не задаются руками: форма кривой фиксирована, а масштаб
 * подбирается так, чтобы матожидание было ровно RTP. Тогда маржа
 * гарантирована математикой, а не подгонкой.
 */
export const PLINKO_ROWS = 12;
export const PLINKO_RTP = 0.97;
/** Форма кривой выплат по лункам (симметричная). Масштабируется под RTP. */
const SHAPES = {
    low: [1.5, 1.25, 1.1, 1.0, 0.9, 0.8, 0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5],
    medium: [3.2, 2.1, 1.4, 1.05, 0.8, 0.5, 0.3, 0.5, 0.8, 1.05, 1.4, 2.1, 3.2],
    high: [18, 8, 3.2, 1.4, 0.6, 0.25, 0.1, 0.25, 0.6, 1.4, 3.2, 8, 18],
};
/** Биномиальное распределение: шанс попасть в лунку k из n рядов. */
export function slotProbabilities(rows = PLINKO_ROWS) {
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
/** Множители под конкретный риск, отмасштабированные под RTP. */
export function multipliers(risk, rows = PLINKO_ROWS, rtp = PLINKO_RTP) {
    const shape = SHAPES[risk];
    const probabilities = slotProbabilities(rows);
    const expected = shape.reduce((sum, value, index) => sum + value * probabilities[index], 0);
    const scale = rtp / expected;
    return shape.map((value) => Math.max(0.1, Math.round(value * scale * 100) / 100));
}
/** Реальный RTP после округления — для честного показа игроку. */
export function actualRtp(risk, rows = PLINKO_ROWS) {
    const probabilities = slotProbabilities(rows);
    const values = multipliers(risk, rows);
    return values.reduce((sum, value, index) => sum + value * probabilities[index], 0);
}
/** Лунка по последовательности шагов: влево = 0, вправо = 1. */
export function slotFromPath(path) {
    return path.reduce((slot, right) => slot + (right ? 1 : 0), 0);
}
/** Множитель для лунки. */
export function multiplierFor(risk, slot) {
    const values = multipliers(risk);
    return values[Math.min(Math.max(slot, 0), values.length - 1)];
}
