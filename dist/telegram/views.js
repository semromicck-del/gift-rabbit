/**
 * Экраны бота: чистые функции, возвращающие текст и клавиатуру.
 * Без сети и без grammY — поэтому легко тестируются и легко меняются.
 */
import { InlineKeyboard } from "grammy";
import { format } from "../core/money.js";
import { DICE_MIN_BET_STARS, MIN_DICE_BET } from "../games/dice.js";
export const MENU = {
    dice: "dice:menu",
    upgrade: "up:menu",
    profile: "menu:profile",
    fairness: "menu:fair",
    topup: "menu:topup",
    back: "menu:main",
};
export function mainMenu(user, available, appUrl) {
    const text = [
        `<b>Привет, ${escapeHtml(user.name)}!</b>`,
        "",
        `Баланс: <b>${format(available)}</b>`,
        "",
        "Выбирай, чем заняться:",
    ].join("\n");
    const keyboard = new InlineKeyboard();
    if (appUrl) {
        keyboard.webApp("🎮 Открыть приложение", appUrl).row();
    }
    keyboard
        .text("🎲 Dice", MENU.dice)
        .text("⬆️ Апгрейдер", MENU.upgrade)
        .row()
        .text("👤 Профиль", MENU.profile)
        .text("🔐 Честность", MENU.fairness)
        .row()
        .text("💰 Пополнить", MENU.topup);
    return { text, keyboard };
}
export function profileView(user, balances, items) {
    const list = items.length === 0
        ? "— пока пусто"
        : items
            .slice(0, 10)
            .map((item) => `• ${item.model} — ${format(item.priceNano)} (${item.state})`)
            .join("\n");
    const text = [
        "<b>Профиль</b>",
        "",
        `Доступно: <b>${format(balances.available)}</b>`,
        `В игре: ${format(balances.locked)}`,
        "",
        "<b>Мои подарки:</b>",
        list,
    ].join("\n");
    const keyboard = new InlineKeyboard().text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function fairnessView(user, commitment, nonce) {
    const text = [
        "<b>Честность игры</b>",
        "",
        "Перед каждой игрой мы публикуем хеш секретного сида:",
        `<code>${commitment}</code>`,
        "",
        `Сыграно раундов: <b>${nonce}</b>`,
        "",
        "После ротации сида вы сможете проверить, что его хеш совпадает с опубликованным, и пересчитать любой исход.",
    ].join("\n");
    const keyboard = new InlineKeyboard().text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function topupView(appUrl) {
    const text = [
        "<b>Пополнение</b>",
        "",
        "Доступно в мини-приложении:",
        "• Telegram Stars — 1 Star = 1 ⭐;",
        "• Telegram-подарок — сдать unique-подарок за внутренние ⭐.",
        "",
        "Открой приложение, чтобы пополнить баланс.",
    ].join("\n");
    const keyboard = new InlineKeyboard();
    if (appUrl)
        keyboard.webApp("Открыть приложение", appUrl).row();
    keyboard.text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function diceMenu(available) {
    const text = [
        "<b>Dice</b>",
        "",
        `Баланс: ${format(available)}`,
        "",
        `Минимальная ставка — ${DICE_MIN_BET_STARS} ⭐.`,
        "",
        "Выбери ставку и шанс. Выплата при победе: ставка × (1 / шанс) × 0.985.",
        "",
        "50% → ×1.97 · 25% → ×3.94 · 10% → ×9.85",
    ].join("\n");
    const keyboard = new InlineKeyboard()
        .text(`${DICE_MIN_BET_STARS} ⭐ · 50%`, `dice:${MIN_DICE_BET}:0.5`)
        .text(`${DICE_MIN_BET_STARS * 2n} ⭐ · 50%`, `dice:${MIN_DICE_BET * 2n}:0.5`)
        .row()
        .text(`${DICE_MIN_BET_STARS} ⭐ · 25%`, `dice:${MIN_DICE_BET}:0.25`)
        .text(`${DICE_MIN_BET_STARS} ⭐ · 10%`, `dice:${MIN_DICE_BET}:0.1`)
        .row()
        .text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function diceResult(result, available) {
    const headline = result.win ? "🎉 <b>Победа</b>" : "💥 <b>Проигрыш</b>";
    const payout = result.win ? format(result.payoutNano) : `−${format(result.amountNano)}`;
    const text = [
        headline,
        "",
        `Бросок: <code>${result.roll.toFixed(4)}</code> (нужно < ${result.chance})`,
        `Ставка: ${format(result.amountNano)}`,
        `Итог: ${payout}`,
        "",
        `Баланс: <b>${format(available)}</b>`,
    ].join("\n");
    const keyboard = new InlineKeyboard()
        .text("🎲 Ещё", MENU.dice)
        .text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function upgradeMenu(targets, stakePrice, available) {
    const keyboard = new InlineKeyboard();
    const lines = ["<b>Апгрейдер</b>", ""];
    if (targets.length === 0) {
        lines.push("Свободных целей в вольте нет. Попробуй позже.");
    }
    else {
        lines.push(`Ставка: подарок «basic» — ${stakePrice ? format(stakePrice) : "—"}`);
        lines.push("Выбери цель:");
        lines.push("");
        for (const t of targets) {
            lines.push(`• ${t.model} — ${format(t.priceNano)} (в наличии: ${t.count})`);
            keyboard.text(`${t.model} · ${format(t.priceNano)}`, `up:play:${t.model}`).row();
        }
    }
    lines.push("");
    lines.push(`Баланс: ${format(available)}`);
    keyboard.text("‹ В меню", MENU.back);
    return { text: lines.join("\n"), keyboard };
}
export function upgradeResult(outcome, available) {
    const headline = outcome.win ? "🎉 <b>Апгрейд удался</b>" : "💥 <b>Не повезло</b>";
    const detail = outcome.win
        ? `Ты получил: <b>${outcome.target.model}</b> (${format(outcome.target.priceNano)})`
        : `Ставка ушла дому. Цель <b>${outcome.target.model}</b> вернулась в вольт.`;
    const text = [
        headline,
        "",
        `Шанс: ${(outcome.chance * 100).toFixed(1)}%`,
        `Бросок: <code>${outcome.roll.toFixed(4)}</code>`,
        "",
        detail,
        "",
        `Баланс: ${format(available)}`,
    ].join("\n");
    const keyboard = new InlineKeyboard()
        .text("⬆️ Ещё", MENU.upgrade)
        .text("‹ В меню", MENU.back);
    return { text, keyboard };
}
export function errorView(message) {
    return {
        text: `⚠️ ${escapeHtml(message)}`,
        keyboard: new InlineKeyboard().text("‹ В меню", MENU.back),
    };
}
export function escapeHtml(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
