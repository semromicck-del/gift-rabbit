/**
 * Проводка Telegram-слоя на grammY.
 * Запуск: BOT_TOKEN=... node src/telegram/bot.ts
 */
import { Bot } from "grammy";
import { format, toNano } from "../core/money.js";
import { GameService } from "./service.js";
import * as views from "./views.js";
export function createBot(token, apiRoot, sharedService) {
    const bot = new Bot(token, apiRoot ? { client: { apiRoot } } : undefined);
    const service = sharedService ?? new GameService();
    const userOf = (ctx) => {
        if (!ctx.from)
            throw new Error("Нет отправителя");
        return service.ensureUser(ctx.from.id, ctx.from.first_name || ctx.from.username || "игрок");
    };
    const show = async (ctx, view) => {
        const options = { parse_mode: "HTML", reply_markup: view.keyboard };
        try {
            await ctx.editMessageText(view.text, options);
        }
        catch {
            await ctx.reply(view.text, options);
        }
    };
    const mainView = (user) => views.mainMenu(user, service.balances(user).available, process.env.MINIAPP_URL);
    bot.command("start", async (ctx) => {
        const user = userOf(ctx);
        const view = mainView(user);
        await ctx.reply(view.text, { parse_mode: "HTML", reply_markup: view.keyboard });
    });
    bot.command("id", async (ctx) => {
        await ctx.reply(`Ваш Telegram ID: <code>${ctx.from?.id}</code>`, { parse_mode: "HTML" });
    });
    bot.command("topup", async (ctx) => {
        const adminId = Number(process.env.ADMIN_ID ?? 0);
        if (!adminId || ctx.from?.id !== adminId) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        const raw = (ctx.match ?? "").trim();
        const amount = raw ? toNano(raw) : toNano("100");
        try {
            const user = service.adminCredit(ctx.from.id, ctx.from.first_name || "Админ", amount);
            await ctx.reply(`Начислено ${format(amount)}. Баланс: ${format(service.balances(user).available)}`);
        }
        catch (error) {
            await ctx.reply(`Не вышло: ${error instanceof Error ? error.message : String(error)}`);
        }
    });
    bot.callbackQuery(views.MENU.back, async (ctx) => {
        await ctx.answerCallbackQuery();
        await show(ctx, mainView(userOf(ctx)));
    });
    bot.callbackQuery(views.MENU.profile, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        const view = views.profileView(user, service.balances(user), service.userItems(user));
        await show(ctx, view);
    });
    bot.callbackQuery(views.MENU.fairness, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        const fair = service.fairness(user);
        await show(ctx, views.fairnessView(user, fair.commitment, fair.nonce));
    });
    bot.callbackQuery(views.MENU.topup, async (ctx) => {
        await ctx.answerCallbackQuery();
        await show(ctx, views.topupView());
    });
    bot.callbackQuery(views.MENU.dice, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        await show(ctx, views.diceMenu(service.balances(user).available));
    });
    bot.callbackQuery(/^dice:(\d+):([\d.]+)$/, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        const amountNano = BigInt(ctx.match[1]);
        const chance = Number(ctx.match[2]);
        try {
            const result = service.playDice(user, amountNano, chance);
            await show(ctx, views.diceResult(result, service.balances(user).available));
        }
        catch (error) {
            await show(ctx, views.errorView(error instanceof Error ? error.message : String(error)));
        }
    });
    bot.callbackQuery(views.MENU.upgrade, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        const owned = service.ownedItems(user);
        const stakePrice = owned.length > 0 ? owned[0].priceNano : null;
        await show(ctx, views.upgradeMenu(service.upgradeTargets(user), stakePrice, service.balances(user).available));
    });
    bot.callbackQuery(/^up:play:(.+)$/, async (ctx) => {
        await ctx.answerCallbackQuery();
        const user = userOf(ctx);
        const model = ctx.match[1];
        const result = service.playUpgrade(user, model);
        if (!result.ok) {
            await show(ctx, views.errorView(result.error));
            return;
        }
        await show(ctx, views.upgradeResult(result.outcome, service.balances(user).available));
    });
    bot.catch((err) => {
        console.error("Ошибка бота:", err.error);
    });
    return { bot, service };
}
async function main() {
    const token = process.env.BOT_TOKEN;
    if (!token) {
        console.error([
            "Не задан BOT_TOKEN.",
            "",
            "1. Открой @BotFather в Telegram",
            "2. /newbot -> получи токен вида 123456:AA...",
            '3. Запусти: $env:BOT_TOKEN="..."; node src/telegram/bot.ts',
        ].join("\n"));
        process.exit(1);
    }
    const { bot } = createBot(token, process.env.TELEGRAM_API_ROOT);
    console.log("Бот запущен (демо-режим: балансы хранятся в памяти процесса)");
    try {
        await bot.start({ onStart: (me) => console.log(`@${me.username} слушает апдейты`) });
    }
    catch (error) {
        console.error("");
        console.error("Не удалось подключиться к Telegram.");
        console.error(error instanceof Error ? error.message : String(error));
        console.error("");
        console.error("Если это таймаут — скорее всего api.telegram.org заблокирован провайдером.");
        console.error("Проверка: node scripts/doctor.ts");
        process.exit(1);
    }
}
const entry = process.argv[1]?.replace(/\\/g, "/") ?? "";
if (entry.endsWith("/telegram/bot.ts")) {
    await main();
}
