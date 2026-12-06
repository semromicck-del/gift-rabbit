import { playUpgrade, upgradeChance } from "../games/upgrader.js";
/**
 * Полный цикл апгрейда.
 *
 * Ключевое: цель резервируется ДО броска. Если свободных копий нет —
 * операция не начинается, а не «обещает» приз.
 *
 * При любом исходе ставка игрока остаётся у дома:
 *  - проигрыш: игрок теряет ставку;
 *  - выигрыш:  игрок получает цель, но отдаёт ставку.
 * Именно так апгрейдер наполняет сток для боксов.
 */
export function runUpgrade(params) {
    const { inventory, userId, stakeItemId, targetModel, spinId } = params;
    const stake = inventory.get(stakeItemId);
    if (stake.owner.kind !== "user" || stake.owner.id !== userId) {
        throw new Error("Ставка не принадлежит пользователю");
    }
    if (stake.state !== "vaulted")
        throw new Error(`Ставка недоступна (${stake.state})`);
    const target = inventory.reserve(targetModel, spinId, { excludeOwnerId: userId });
    if (!target)
        throw new Error(`Нет в наличии: ${targetModel}`);
    inventory.transition(stakeItemId, "in_battle", { by: spinId });
    try {
        const chance = upgradeChance({ stakeNano: stake.priceNano, targetNano: target.priceNano, edge: params.edge });
        const result = playUpgrade({
            stakeNano: stake.priceNano,
            targetNano: target.priceNano,
            ctx: params.ctx,
            edge: params.edge,
        });
        if (result.win) {
            inventory.award(target.id, userId);
        }
        else {
            inventory.release(spinId);
        }
        inventory.transition(stakeItemId, "vaulted", { owner: { kind: "house", id: "house" } });
        return { win: result.win, roll: result.roll, chance, target };
    }
    catch (error) {
        // Любая ошибка — возвращаем и цель, и ставку в исходное состояние
        inventory.release(spinId);
        inventory.transition(stakeItemId, "vaulted", { owner: stake.owner });
        throw error;
    }
}
