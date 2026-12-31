/**
 * Проводка Telegram-слоя на grammY.
 * Запуск: BOT_TOKEN=... node src/telegram/bot.ts
 */
import { Bot } from "grammy";
import { format, fromNano, toNano } from "../core/money.js";
import { GameService } from "./service.js";
import { fetchBusinessUniqueGifts, transferBusinessGift, } from "./businessGifts.js";
import * as views from "./views.js";
export function createBot(token, apiRoot, sharedService, hooks = {}) {
    const bot = new Bot(token, apiRoot ? { client: { apiRoot } } : undefined);
    const service = sharedService ?? new GameService();
    const adminId = Number(process.env.ADMIN_ID ?? 0);
    // Рабочий аккаунт, через Telegram Business которого отправляются подарки.
    // Можно переопределить переменной BUSINESS_OWNER_ID в окружении.
    const businessOwnerId = Number(process.env.BUSINESS_OWNER_ID || 8742554681);
    const withdrawAdmins = new Set([adminId, businessOwnerId].filter((id) => id > 0));
    const payoutAdmins = new Set((adminId > 0 ? [adminId] : [businessOwnerId]).filter((id) => id > 0));
    const pendingRejects = new Map();
    const pendingSupport = new Map();
    const supportReplies = new Map();
    const rejectWithReason = async (ctx, id, reason) => {
        let request;
        try {
            request = service.rejectWithdrawal(id, reason);
        }
        catch (error) {
            await ctx.reply(`Не удалось отклонить вывод: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        hooks.persist?.();
        await ctx.reply(`Заявка ${request.id} отклонена, ${request.stars.toLocaleString("ru-RU")} ⭐ возвращены игроку.`);
        try {
            await ctx.api.sendMessage(request.telegramId, `❌ Заявка на вывод отклонена. ${request.stars.toLocaleString("ru-RU")} ⭐ возвращены на баланс.\n` +
                `Причина: ${request.rejectReason}`);
        }
        catch {
            // Пользователь мог заблокировать бота.
        }
    };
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
    const askSupport = async (ctx, user) => {
        pendingSupport.set(user.telegramId, true);
        await ctx.reply("Опиши проблему одним сообщением — я передам обращение администратору.\n" +
            "Можно указать свой Telegram ID и что именно случилось. Для отмены — /cancel.");
    };
    bot.command("start", async (ctx) => {
        const user = userOf(ctx);
        const payload = (ctx.match ?? "").trim();
        if (payload === "support") {
            await askSupport(ctx, user);
            return;
        }
        if (/^\d+$/.test(payload)) {
            const inviterId = Number(payload);
            if (inviterId > 0 && inviterId !== user.telegramId) {
                service.registerFriendJoin(inviterId, user.telegramId, user.name);
                hooks.persist?.();
            }
        }
        const view = mainView(user);
        await ctx.reply(view.text, { parse_mode: "HTML", reply_markup: view.keyboard });
    });
    bot.command("invite", async (ctx) => {
        const inviter = userOf(ctx);
        await ctx.reply(`Пригласи друзей: https://t.me/rabbitgift_bot?start=${inviter.telegramId}\n` +
            "Когда два друга войдут в бота, в приложении откроется второй бесплатный подарок.");
    });
    bot.command("id", async (ctx) => {
        await ctx.reply(`Ваш Telegram ID: <code>${ctx.from?.id}</code>`, { parse_mode: "HTML" });
    });
    bot.command("support", async (ctx) => {
        const user = userOf(ctx);
        await askSupport(ctx, user);
    });
    bot.on("business_connection", async (ctx) => {
        const connection = ctx.businessConnection;
        if (!connection)
            return;
        if (!businessOwnerId || connection.user.id !== businessOwnerId) {
            console.warn(`Business-подключение проигнорировано: user_id=${connection.user.id}, нужен BUSINESS_OWNER_ID=${businessOwnerId || "не задан"}`);
            return;
        }
        const rights = connection.rights;
        service.upsertBusinessConnection({
            id: connection.id,
            ownerId: connection.user.id,
            ownerName: [connection.user.first_name, connection.user.last_name].filter(Boolean).join(" ") ||
                connection.user.username ||
                "Business",
            ownerUsername: connection.user.username ?? null,
            userChatId: connection.user_chat_id,
            connectedAt: connection.date > 0 ? connection.date * 1000 : Date.now(),
            updatedAt: Date.now(),
            isEnabled: connection.is_enabled,
            rights: {
                canViewGiftsAndStars: rights?.can_view_gifts_and_stars === true,
                canTransferAndUpgradeGifts: rights?.can_transfer_and_upgrade_gifts === true,
                canChangeGiftSettings: rights?.can_change_gift_settings === true,
                canTransferStars: rights?.can_transfer_stars === true,
            },
        });
        hooks.persist?.();
        console.log(`Business: ${connection.is_enabled ? "подключён" : "отключён"} @${connection.user.username ?? connection.user.id}; ` +
            `view=${rights?.can_view_gifts_and_stars === true}, transfer=${rights?.can_transfer_and_upgrade_gifts === true}`);
    });
    bot.command("business", async (ctx) => {
        if (!ctx.from)
            return;
        const connection = service.activeBusinessConnection();
        const configured = businessOwnerId === ctx.from.id;
        if (!configured) {
            await ctx.reply("Команда доступна только владельцу Business-аккаунта.");
            return;
        }
        if (!connection) {
            await ctx.reply("Активный Business-аккаунт не подключён.\n" +
                "Настройки Telegram → Telegram Business → Чат-боты → добавь бота и дай права на подарки.");
            return;
        }
        const missing = [];
        if (!connection.rights.canViewGiftsAndStars)
            missing.push("просмотр подарков и звёзд");
        if (!connection.rights.canTransferAndUpgradeGifts)
            missing.push("передача и улучшение подарков");
        await ctx.reply(`Business: ${connection.ownerName}${connection.ownerUsername ? ` (@${connection.ownerUsername})` : ""}\n` +
            `Подключение: ${connection.isEnabled ? "активно" : "выключено"}\n` +
            `Права: ${missing.length ? `не хватает — ${missing.join(", ")}` : "на месте"}`);
    });
    // Временный админский вывод купленного подарка обратно в Telegram.
    // Нужен для тестирования выкупа: звёзды не списываются.
    bot.command("withdraw", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId || !withdrawAdmins.has(senderId)) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        if (ctx.chat?.type !== "private") {
            await ctx.reply("Эту команду нужно использовать в личке с ботом.");
            return;
        }
        const connection = service.activeBusinessConnection();
        if (!connection) {
            await ctx.reply("Активный Business-аккаунт не подключён.");
            return;
        }
        if (!connection.rights.canTransferAndUpgradeGifts) {
            await ctx.reply("У бота нет права на передачу подарков в Telegram Business.");
            return;
        }
        let gifts;
        try {
            const result = await fetchBusinessUniqueGifts({
                botToken: token,
                apiRoot,
                businessConnectionId: connection.id,
            });
            gifts = result.gifts;
        }
        catch (error) {
            await ctx.reply(`Не удалось получить подарки Business-аккаунта: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        const args = (ctx.match ?? "").trim().split(/\s+/).filter(Boolean);
        if (args.length === 0) {
            if (gifts.length === 0) {
                await ctx.reply("В Business-аккаунте нет unique-подарков.");
                return;
            }
            const rows = gifts.slice(0, 40).map((gift) => {
                const status = gift.canBeTransferred ? "можно вывести" : "нельзя передать";
                return `${gift.name} — ${status}`;
            });
            await ctx.reply(`Подарки в Business-аккаунте:\n${rows.join("\n")}${gifts.length > 40 ? `\n…и ещё ${gifts.length - 40}` : ""}\n\n` +
                "Тестовый вывод: /withdraw <имя подарка> [Telegram ID получателя].\n" +
                "Без ID подарок вернётся последнему продавцу (если он был), иначе — тебе. Звёзды не списываются.");
            return;
        }
        const targetRaw = args.length >= 2 && /^\d+$/.test(args[args.length - 1] ?? "") ? args.pop() : undefined;
        const requested = args.join(" ").trim();
        if (!requested) {
            await ctx.reply("Укажи имя подарка.");
            return;
        }
        const normalize = (value) => value.toLowerCase().replace(/[^a-z0-9а-яё]/gi, "");
        const query = normalize(requested);
        const gift = gifts.find((item) => normalize(item.name) === query) ??
            gifts.find((item) => query.length >= 3 && normalize(item.name).includes(query));
        if (!gift) {
            await ctx.reply("Подарок с таким именем не найден в Business-аккаунте. Отправь /withdraw без аргументов, чтобы увидеть список.");
            return;
        }
        if (!gift.canBeTransferred || !gift.ownedGiftId) {
            await ctx.reply("Этот подарок нельзя передать из Business-аккаунта.");
            return;
        }
        let targetId = senderId;
        let targetDescription = "тебе";
        if (targetRaw) {
            targetId = Number(targetRaw);
            targetDescription = `получателю ${targetId}`;
        }
        else {
            const lastSale = service
                .allNftSellOrders()
                .filter((order) => order.giftName === gift.name && order.status === "completed")
                .sort((a, b) => b.updatedAt - a.updatedAt)[0];
            if (lastSale) {
                targetId = lastSale.telegramId;
                targetDescription = `продавцу ${targetId}`;
            }
        }
        if (!Number.isSafeInteger(targetId) || targetId <= 0) {
            await ctx.reply("Неверный Telegram ID получателя.");
            return;
        }
        if (gift.transferStarCount > 0 && !connection.rights.canTransferStars) {
            await ctx.reply("Для вывода нужен доступ бота к «Перевод звезд» в Telegram Business.");
            return;
        }
        try {
            await transferBusinessGift({
                botToken: token,
                apiRoot,
                businessConnectionId: connection.id,
                ownedGiftId: gift.ownedGiftId,
                newOwnerChatId: targetId,
                starCount: gift.transferStarCount,
            });
            await ctx.reply(`Подарок ${gift.name} отправлен в Telegram ${targetDescription}. Если он не появился в профиле, проверь, что получатель писал боту за последние 24 часа.`);
        }
        catch (error) {
            await ctx.reply(`Не удалось вывести подарок: ${error instanceof Error ? error.message : String(error)}. ` +
                "Проверь права Business-бота на передачу подарков и активность чата получателя за последние 24 часа.");
        }
    });
    // Ручной вывод звёзд: заявка приходит админу, он отправляет TON и подтверждает.
    bot.command("payouts", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId || !payoutAdmins.has(senderId)) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        const pending = service.pendingWithdrawals();
        if (pending.length === 0) {
            await ctx.reply("Заявок на вывод нет.");
            return;
        }
        const rows = pending.map((request) => `${request.id} · ${request.name} (ID ${request.telegramId})\n` +
            `${request.stars.toLocaleString("ru-RU")} ⭐ → ${fromNano(BigInt(request.tonNano))} TON\n` +
            `${request.address}\n` +
            `Оплатить: /paid ${request.id}\n` +
            `Отклонить: /reject ${request.id}`);
        await ctx.reply(`Заявки на вывод:\n\n${rows.join("\n\n")}`);
    });
    bot.command("paid", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId || !payoutAdmins.has(senderId)) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        if (ctx.chat?.type !== "private") {
            await ctx.reply("Эту команду нужно использовать в личке с ботом.");
            return;
        }
        const [id, ...hashParts] = (ctx.match ?? "").trim().split(/\s+/).filter(Boolean);
        const txHash = hashParts.join(" ");
        if (!id) {
            await ctx.reply("Формат: /paid <id заявки> [txhash]");
            return;
        }
        let request;
        try {
            request = service.markWithdrawalPaid(id, txHash);
        }
        catch (error) {
            await ctx.reply(`Не удалось подтвердить вывод: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        hooks.persist?.();
        await ctx.reply(`Вывод ${request.id} подтверждён: ${request.stars.toLocaleString("ru-RU")} ⭐ → ${fromNano(BigInt(request.tonNano))} TON.`);
        const thanks = request.adminMessage || GameService.WITHDRAW_THANKS;
        try {
            await ctx.api.sendMessage(request.telegramId, `✅ Вывод исполнен: ${request.stars.toLocaleString("ru-RU")} ⭐ → ${fromNano(BigInt(request.tonNano))} TON.` +
                (request.txHash ? `\nХеш транзакции: ${request.txHash}` : "") +
                `\n\n${thanks}`);
        }
        catch {
            // Пользователь мог заблокировать бота — заявка всё равно закрыта.
        }
    });
    bot.command("note", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId || !payoutAdmins.has(senderId)) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        if (ctx.chat?.type !== "private") {
            await ctx.reply("Эту команду нужно использовать в личке с ботом.");
            return;
        }
        const [id, ...messageParts] = (ctx.match ?? "").trim().split(/\s+/).filter(Boolean);
        if (!id) {
            await ctx.reply("Формат: /note <id заявки> <текст для игрока>");
            return;
        }
        let request;
        try {
            request = service.setWithdrawalMessage(id, messageParts.join(" "));
        }
        catch (error) {
            await ctx.reply(`Не удалось изменить сообщение: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        hooks.persist?.();
        await ctx.reply(`Сообщение для заявки ${request.id} сохранено:\n${request.adminMessage || GameService.WITHDRAW_THANKS}`);
    });
    bot.command("reject", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId || !payoutAdmins.has(senderId)) {
            await ctx.reply("Команда доступна только администратору.");
            return;
        }
        if (ctx.chat?.type !== "private") {
            await ctx.reply("Эту команду нужно использовать в личке с ботом.");
            return;
        }
        const [id, ...reasonParts] = (ctx.match ?? "").trim().split(/\s+/).filter(Boolean);
        if (!id) {
            await ctx.reply("Формат: /reject <id заявки> <причина>");
            return;
        }
        const reason = reasonParts.join(" ").trim();
        if (!reason) {
            const request = service.withdrawalById(id);
            if (!request) {
                await ctx.reply("Заявка на вывод не найдена.");
                return;
            }
            if (request.status !== "pending") {
                await ctx.reply("Заявка уже обработана.");
                return;
            }
            pendingRejects.set(senderId, request.id);
            await ctx.reply(`Напиши причину отклонения для заявки ${request.id} одним сообщением.\nДля отмены — /cancel.`);
            return;
        }
        pendingRejects.delete(senderId);
        await rejectWithReason(ctx, id, reason);
    });
    bot.command("cancel", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId)
            return;
        if (pendingSupport.delete(senderId)) {
            await ctx.reply("Запрос в поддержку отменён.");
            return;
        }
        if (payoutAdmins.has(senderId) && pendingRejects.delete(senderId)) {
            await ctx.reply("Отклонение отменено.");
            return;
        }
        await ctx.reply("Сейчас нечего отменять.");
    });
    bot.on("pre_checkout_query", async (ctx) => {
        const query = ctx.preCheckoutQuery;
        if (!query)
            return;
        const invoice = service.starsDepositById(query.invoice_payload);
        const ok = !!invoice &&
            invoice.status === "pending" &&
            invoice.telegramId === query.from.id &&
            query.currency === "XTR" &&
            query.total_amount === invoice.stars;
        try {
            if (ok)
                await ctx.answerPreCheckoutQuery(true);
            else
                await ctx.answerPreCheckoutQuery(false, "Счёт не найден или уже обработан");
        }
        catch (error) {
            console.error("pre_checkout_query:", error instanceof Error ? error.message : error);
        }
    });
    bot.on("message", async (ctx, next) => {
        const payment = ctx.message?.successful_payment;
        if (!payment) {
            await next();
            return;
        }
        const senderId = ctx.from?.id;
        const invoice = service.starsDepositById(payment.invoice_payload);
        if (!invoice ||
            !senderId ||
            invoice.telegramId !== senderId ||
            payment.currency !== "XTR" ||
            payment.total_amount !== invoice.stars) {
            console.warn(`Stars deposit: неизвестный платёж payload=${payment.invoice_payload} from=${senderId ?? "?"} ` +
                `currency=${payment.currency} amount=${payment.total_amount}`);
            return;
        }
        if (invoice.status === "paid")
            return;
        try {
            const paid = service.markStarsDepositPaid(invoice.id, payment.telegram_payment_charge_id);
            hooks.persist?.();
            await ctx.reply(`Баланс пополнен на ${paid.stars} ⭐.`);
        }
        catch (error) {
            console.error("Stars deposit:", error instanceof Error ? error.message : error);
            await ctx.reply("Не удалось зачислить платёж. Напиши администратору.");
        }
    });
    bot.command("topup", async (ctx) => {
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
        await show(ctx, views.topupView(process.env.MINIAPP_URL));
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
    bot.on("message:text", async (ctx) => {
        const senderId = ctx.from?.id;
        if (!senderId)
            return;
        const text = (ctx.message.text ?? "").trim();
        if (!text)
            return;
        // Админ отвечает на пересланное обращение в поддержку.
        if (payoutAdmins.has(senderId) && ctx.message.reply_to_message) {
            const key = `${senderId}:${ctx.message.reply_to_message.message_id}`;
            const userId = supportReplies.get(key);
            if (userId) {
                try {
                    await ctx.api.sendMessage(userId, `💬 Ответ поддержки:\n\n${text.slice(0, 4000)}`);
                    await ctx.reply("Ответ отправлен пользователю.");
                }
                catch {
                    await ctx.reply("Не удалось отправить ответ пользователю.");
                }
                return;
            }
        }
        // Пользователь пишет обращение после /support.
        if (pendingSupport.has(senderId)) {
            if (text.startsWith("/")) {
                await ctx.reply("Напиши сообщение текстом или отправь /cancel.");
                return;
            }
            pendingSupport.delete(senderId);
            if (payoutAdmins.size === 0) {
                await ctx.reply("Поддержка временно недоступна. Попробуй позже.");
                return;
            }
            const from = ctx.from;
            const name = [from?.first_name, from?.last_name].filter(Boolean).join(" ") || "Игрок";
            const username = from?.username ? ` (@${from.username})` : "";
            const adminText = [
                "🆘 Обращение в поддержку",
                "",
                `От: ${name}${username}`,
                `ID: ${senderId}`,
                "",
                text.slice(0, 3500),
                "",
                "Ответь reply на это сообщение — ответ уйдёт пользователю.",
            ].join("\n");
            let delivered = 0;
            for (const adminId of payoutAdmins) {
                try {
                    const sent = await ctx.api.sendMessage(adminId, adminText);
                    supportReplies.set(`${adminId}:${sent.message_id}`, senderId);
                    delivered += 1;
                }
                catch (error) {
                    console.error(`Поддержка: не удалось отправить админу ${adminId}: ${error instanceof Error ? error.message : error}`);
                }
            }
            if (delivered === 0) {
                await ctx.reply("Не удалось передать обращение в поддержку. Попробуй позже.");
                return;
            }
            await ctx.reply("Обращение передано в поддержку. Ответ придёт в этот чат.");
            return;
        }
        if (!payoutAdmins.has(senderId))
            return;
        const id = pendingRejects.get(senderId);
        if (!id)
            return;
        if (text.startsWith("/")) {
            await ctx.reply("Напиши причину отклонения текстом или отправь /cancel.");
            return;
        }
        pendingRejects.delete(senderId);
        await rejectWithReason(ctx, id, text);
    });
    bot.catch((err) => {
        console.error("Ошибка бота:", err.error);
    });
    // Профиль бота: команды, описания и кнопка Mini App применяются при старте.
    // Аватар по-прежнему загружается через BotFather.
    void (async () => {
        try {
            await bot.api.setMyCommands([
                { command: "start", description: "Открыть игру" },
                { command: "invite", description: "Пригласить друзей" },
                { command: "id", description: "Узнать свой Telegram ID" },
                { command: "support", description: "Поддержка" },
            ]);
            await bot.api.setMyShortDescription("Gift Rabbit — кейсы, Dice, Плинко, Монетка и Котёл. Бесплатный подарок каждый день.");
            await bot.api.setMyDescription("Gift Rabbit — мини-приложение с кейсами, Dice, Плинко, Монеткой и Котлом. " +
                "Забирай бесплатный подарок раз в 24 часа, приглашай друзей и следи за live-выигрышами. " +
                "Внутренние звёзды — игровая валюта.\n\nПоддержка: /support");
            const appUrl = (process.env.MINIAPP_URL ?? "").trim();
            if (appUrl) {
                await bot.api.setChatMenuButton({
                    menu_button: {
                        type: "web_app",
                        text: "Играть",
                        web_app: { url: appUrl },
                    },
                });
            }
        }
        catch (error) {
            console.error("Профиль бота не настроен:", error instanceof Error ? error.message : String(error));
        }
    })();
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
