import { ACCOUNT } from "../core/ledger.js";
import { DICE_MIN_BET_STARS, MIN_DICE_BET, playDice } from "../games/dice.js";
/**
 * Один раунд Dice с полным денежным циклом:
 *   lock -> бросок -> settle (выплата или зачисление проигрыша в банк дома).
 *
 * roundId делает операцию идемпотентной: повторный вызов с тем же id
 * не проведёт деньги дважды.
 */
export function playDiceRound(params) {
    const { ledger, userId, amountNano, roundId } = params;
    if (amountNano < MIN_DICE_BET) {
        throw new Error(`Минимальная ставка — ${DICE_MIN_BET_STARS} ⭐`);
    }
    if (ledger.balance(ACCOUNT.userAvailable(userId)) < amountNano) {
        throw new Error("Недостаточно средств");
    }
    ledger.post({
        id: `${roundId}:lock`,
        entries: [
            { account: ACCOUNT.userAvailable(userId), delta: -amountNano },
            { account: ACCOUNT.userLocked(userId), delta: amountNano },
        ],
        meta: { game: "dice", roundId },
    });
    const result = playDice({
        amountNano,
        chance: params.chance,
        ctx: params.ctx,
        edge: params.edge,
    });
    const entries = result.win
        ? [
            { account: ACCOUNT.userLocked(userId), delta: -amountNano },
            { account: ACCOUNT.userAvailable(userId), delta: result.payoutNano },
            { account: ACCOUNT.houseBank, delta: -(result.payoutNano - amountNano) },
        ]
        : [
            { account: ACCOUNT.userLocked(userId), delta: -amountNano },
            { account: ACCOUNT.houseBank, delta: amountNano },
        ];
    ledger.post({
        id: `${roundId}:settle`,
        entries,
        meta: { game: "dice", roundId, win: result.win },
    });
    return result;
}
