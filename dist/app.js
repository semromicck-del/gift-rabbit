/**
 * Демонстрация ядра: депозит -> игра -> честный рандом -> расчёт -> сверка.
 * Запуск: node src/app.ts
 */
import { ACCOUNT, Ledger } from "./core/ledger.js";
import { Inventory } from "./core/inventory.js";
import { format, toNano } from "./core/money.js";
import { commit, newServerSeed } from "./core/rng.js";
import { playDiceRound } from "./engine/diceEngine.js";
import { runUpgrade } from "./engine/upgradeEngine.js";
const ledger = new Ledger();
const inventory = new Inventory();
// --- 1. Депозит -------------------------------------------------------------
const userId = "alice";
ledger.post({
    id: "deposit-1",
    entries: [
        { account: ACCOUNT.externalDeposit, delta: -toNano("300") },
        { account: ACCOUNT.userAvailable(userId), delta: toNano("300") },
    ],
    meta: { type: "deposit", userId },
});
console.log("Депозит:", format(ledger.balance(ACCOUNT.userAvailable(userId))));
// --- 2. Provably fair -------------------------------------------------------
const serverSeed = newServerSeed();
const commitment = commit(serverSeed);
console.log("Commitment (публикуется до игры):", commitment.slice(0, 16) + "...");
// --- 3. Серия ставок в Dice -------------------------------------------------
const rounds = 20_000;
const bet = toNano("1");
let totalBet = 0n;
let totalPayout = 0n;
let wins = 0;
for (let i = 0; i < rounds; i++) {
    const result = playDiceRound({
        ledger,
        userId,
        amountNano: bet,
        chance: 0.5,
        ctx: { serverSeed, clientSeed: "alice-client-seed", nonce: i, game: "dice" },
        roundId: `dice-${i}`,
    });
    totalBet += bet;
    totalPayout += result.payoutNano;
    if (result.win)
        wins++;
}
const rtp = Number(totalPayout) / Number(totalBet);
console.log(`\nDice: ${rounds} ставок по 1 GRAM`);
console.log(`  побед: ${wins} (${((wins / rounds) * 100).toFixed(2)}%)`);
console.log(`  фактический RTP: ${(rtp * 100).toFixed(2)}% (цель 98.5%)`);
// --- 4. Инвентарь и апгрейдер ----------------------------------------------
inventory.add({
    id: "stake-1",
    nftAddress: "UQstake",
    collection: "gifts",
    model: "basic",
    priceNano: toNano("8"),
    owner: { kind: "user", id: userId },
});
for (let n = 1; n <= 3; n++) {
    inventory.add({
        id: `cat-${n}`,
        nftAddress: `UQcat${n}`,
        collection: "gifts",
        model: "cat",
        priceNano: toNano("10"),
        owner: { kind: "house", id: "house" },
    });
}
console.log("\nДоступные цели в вольте:", inventory.availableModels());
const outcome = runUpgrade({
    inventory,
    userId,
    stakeItemId: "stake-1",
    targetModel: "cat",
    ctx: { serverSeed, clientSeed: "alice-client-seed", nonce: 1, game: "upgrade" },
    spinId: "spin-1",
});
console.log(`\nАпгрейд: шанс ${(outcome.chance * 100).toFixed(1)}%, бросок ${outcome.roll.toFixed(4)}`);
console.log(`  результат: ${outcome.win ? "ПОБЕДА" : "проигрыш"}`);
console.log(`  цель ${outcome.target.id}: ${inventory.get(outcome.target.id).state}`);
console.log(`  ставка stake-1: ${inventory.get("stake-1").state}, владелец ${inventory.get("stake-1").owner.kind}`);
console.log("  остаток целей:", inventory.availableModels());
// --- 5. Сверка --------------------------------------------------------------
console.log("\n--- Итог ---");
console.log("Баланс игрока:", format(ledger.balance(ACCOUNT.userAvailable(userId))));
console.log("Банк дома:    ", format(ledger.balance(ACCOUNT.houseBank)));
console.log("Транзакций:   ", ledger.txCount());
ledger.assertZeroSum();
console.log("Леджер сходится: сумма всех счетов = 0 ✓");
