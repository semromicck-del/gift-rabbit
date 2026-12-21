import { rollFloat } from "../core/rng.js";
/**
 * Апгрейдер: игрок меняет свой предмет на более дорогой с некоторым шансом.
 *
 *   шанс = (стоимость ставки / стоимость цели) * (1 - edge)
 *
 * Цель берётся ТОЛЬКО из реального стока вольта — тогда выдача всегда возможна
 * и никаких закупок в момент выигрыша не требуется.
 */
export const UPGRADE_EDGE = 0.06;
export const MIN_UPGRADE_CHANCE = 0.01;
export const MAX_UPGRADE_CHANCE = 0.95;
export function upgradeChance(params) {
    const edge = params.edge ?? UPGRADE_EDGE;
    if (params.stakeNano <= 0n)
        throw new Error("Ставка должна быть > 0");
    if (params.targetNano <= params.stakeNano) {
        throw new Error("Цель должна быть дороже ставки");
    }
    const raw = (Number(params.stakeNano) / Number(params.targetNano)) * (1 - edge);
    return Math.min(MAX_UPGRADE_CHANCE, Math.max(MIN_UPGRADE_CHANCE, raw));
}
export function playUpgrade(params) {
    const chance = upgradeChance(params);
    const roll = rollFloat(params.ctx);
    return { win: roll < chance, roll, chance };
}
