import { mulFloatFloor, NANO } from "../core/money.js";
import { rollFloat } from "../core/rng.js";
/**
 * Dice: игрок выбирает вероятность победы.
 * Выплата = ставка / шанс * (1 - edge). При шансе 50% и edge 1.5% -> x1.97.
 *
 * Матожидание игрока = шанс * выплата = (1 - edge) — то есть RTP 98.5%.
 */
export const DICE_EDGE = 0.015;
export const MIN_CHANCE = 0.01;
export const MAX_CHANCE = 0.95;
export const DICE_MIN_BET_STARS = 25n;
export const MIN_DICE_BET = DICE_MIN_BET_STARS * NANO;
export function diceMultiplier(chance, edge = DICE_EDGE) {
    if (chance < MIN_CHANCE || chance > MAX_CHANCE) {
        throw new Error(`Шанс вне диапазона: ${chance}`);
    }
    return (1 / chance) * (1 - edge);
}
export function playDice(params) {
    const { amountNano, chance, ctx } = params;
    const edge = params.edge ?? DICE_EDGE;
    if (amountNano < MIN_DICE_BET) {
        throw new Error(`Минимальная ставка — ${DICE_MIN_BET_STARS} ⭐`);
    }
    const multiplier = diceMultiplier(chance, edge);
    const roll = rollFloat(ctx);
    const win = roll < chance;
    const payoutNano = win ? amountNano + mulFloatFloor(amountNano, multiplier - 1) : 0n;
    return { win, roll, chance, multiplier, payoutNano };
}
export function diceRtp(chance, edge = DICE_EDGE) {
    return chance * diceMultiplier(chance, edge);
}
