/**
 * Деньги храним ТОЛЬКО в целых нано-GRAM (1 GRAM = 1e9).
 * Никаких float в балансах — иначе копейки разъедутся за неделю.
 */
export const NANO = 1000000000n;
export const DECIMALS = 9;
export const TICKER = "GRAM";
const AMOUNT_RE = /^\d+(\.\d{1,9})?$/;
/** "1.5" -> 1500000000n */
export function toNano(input) {
    const s = String(input).trim();
    if (!AMOUNT_RE.test(s))
        throw new Error(`Некорректная сумма: ${input}`);
    const [int, frac = ""] = s.split(".");
    const fracPadded = (frac + "0".repeat(DECIMALS)).slice(0, DECIMALS);
    return BigInt(int) * NANO + BigInt(fracPadded);
}
/** 1500000000n -> "1.5" */
export function fromNano(value) {
    const negative = value < 0n;
    const abs = negative ? -value : value;
    const int = abs / NANO;
    const frac = (abs % NANO).toString().padStart(DECIMALS, "0").replace(/0+$/, "");
    return `${negative ? "-" : ""}${int}${frac ? "." + frac : ""}`;
}
/** Для логов и UI: "1.5 GRAM" */
export function format(value) {
    return `${fromNano(value)} ${TICKER}`;
}
/** Доля от суммы с округлением ВНИЗ (в пользу дома). */
export function mulDivFloor(value, numerator, denominator) {
    if (numerator < 0 || denominator <= 0)
        throw new Error("mulDivFloor: bad args");
    return (value * BigInt(Math.round(numerator * 1e6))) / BigInt(Math.round(denominator * 1e6));
}
const FLOAT_SCALE = 1000000000n;
/**
 * Умножение денег на дробный коэффициент (например, множитель 1.97).
 * Округление всегда ВНИЗ — остаток остаётся у дома, а не у игрока.
 */
export function mulFloatFloor(value, factor) {
    if (!Number.isFinite(factor) || factor < 0)
        throw new Error(`mulFloatFloor: bad factor ${factor}`);
    const scaled = BigInt(Math.round(factor * 1e9));
    return (value * scaled) / FLOAT_SCALE;
}
