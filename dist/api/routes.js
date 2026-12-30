/**
 * HTTP API мини-аппа. Игра считается на сервере:
 * клиент не может подкрутить баланс или исход.
 */
import { GameService, } from "../telegram/service.js";
import { parseInitDataParams, validateInitData } from "./auth.js";
import { fetchUserNftGifts } from "../telegram/nftGifts.js";
import { fetchBusinessGiftNames } from "../telegram/businessGifts.js";
import { fetchGiftFloorQuote, TG_GIFTS_SOURCE } from "../telegram/giftPrice.js";
import { createStarsInvoiceLink } from "../telegram/payments.js";
import { buildTonCommentPayload } from "../telegram/tonDeposits.js";
import { DICE_MIN_BET_STARS, MIN_DICE_BET } from "../games/dice.js";
import { fromNano } from "../core/money.js";
const NFT_GIFTS_CACHE_MS = 60_000;
const NFT_SELL_QUOTE_TTL_MS = 15 * 60_000;
const NFT_PRICE_CACHE_MS = 60_000;
const NFT_PRICE_CONCURRENCY = 3;
const nftGiftsCache = new Map();
const nftPriceCache = new Map();
export function invalidateNftGiftsCache(telegramId) {
    nftGiftsCache.delete(telegramId);
}
function sellBusinessView(connection) {
    const link = connection.ownerUsername
        ? `https://t.me/${connection.ownerUsername}`
        : `tg://user?id=${connection.ownerId}`;
    return {
        name: connection.ownerName,
        username: connection.ownerUsername,
        link,
    };
}
function sellOrderView(order) {
    return {
        id: order.id,
        giftName: order.giftName,
        title: order.title,
        baseName: order.baseName,
        number: order.number,
        model: order.model,
        sourceCurrency: order.sourceCurrency,
        sourceAmount: order.sourceAmount,
        sourceMarket: order.sourceMarket,
        sourceAt: order.sourceAt,
        starsPerTon: order.starsPerTon,
        marketStars: order.marketStars,
        payoutStars: order.payoutStars,
        payoutNano: order.payoutNano,
        status: order.status,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
        expiresAt: order.expiresAt,
        confirmedAt: order.confirmedAt,
        completedAt: order.completedAt,
        txId: order.txId,
    };
}
function requireSellBusiness(ctx, res) {
    const connection = ctx.service.activeBusinessConnection();
    if (!connection) {
        json(res, 409, {
            error: "Business-аккаунт не подключён. Подключи бота в Telegram Business и дай права на просмотр подарков и передачу.",
        });
        return null;
    }
    if (!connection.rights.canTransferAndUpgradeGifts) {
        json(res, 409, {
            error: "Business-аккаунту не хватает права на передачу и улучшение подарков.",
        });
        return null;
    }
    return connection;
}
function json(res, status, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
    });
    res.end(body);
}
async function readBody(req) {
    const chunks = [];
    for await (const chunk of req)
        chunks.push(chunk);
    if (chunks.length === 0)
        return {};
    try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        return typeof parsed === "object" && parsed !== null ? parsed : {};
    }
    catch {
        return {};
    }
}
function statusPayload(service, user) {
    const status = service.statusInfo(user);
    return {
        key: status.key,
        title: status.title,
        level: status.level,
        spentNano: status.spentNano.toString(),
        progress: status.progress,
        dailyBonusStars: status.dailyBonusStars,
        next: status.next
            ? {
                title: status.next.title,
                genitive: status.next.genitive,
                level: status.next.level,
                fromNano: status.next.fromNano.toString(),
                remainingNano: status.next.remainingNano.toString(),
            }
            : null,
    };
}
function statePayload(service, user) {
    const balances = service.balances(user);
    const owned = service.ownedItems(user);
    const stake = owned.length > 0 ? owned.reduce((a, b) => (a.priceNano < b.priceNano ? a : b)) : null;
    const giftMarket = service.giftMarket();
    return {
        name: user.name,
        balance: balances.available.toString(),
        locked: balances.locked.toString(),
        items: service.userItems(user).map((i) => ({
            id: i.id,
            model: i.model,
            priceNano: i.priceNano.toString(),
            state: i.state,
        })),
        targets: service.upgradeTargets(user).map((t) => ({
            model: t.model,
            priceNano: t.priceNano.toString(),
            count: t.count,
        })),
        stake: stake ? { id: stake.id, model: stake.model, priceNano: stake.priceNano.toString() } : null,
        commitment: user.commitment,
        nonce: user.nonce,
        gift: service.giftInfo(user),
        rabbitTapRewardGiven: Boolean(user.rabbitTapRewardGiven),
        friendGift: service.friendGiftInfo(user),
        status: statusPayload(service, user),
        giftMarket: {
            sellRateBps: giftMarket.sellRateBps,
            stock: giftMarket.stock.map((item) => ({
                id: item.id,
                model: item.model,
                priceNano: item.priceNano.toString(),
                count: item.count,
            })),
        },
    };
}
function potPayload(service, user) {
    const pot = service.potState(user);
    return {
        roundId: pot.roundId,
        endsAt: pot.endsAt,
        secondsLeft: pot.secondsLeft,
        ticketPriceNano: pot.ticketPriceNano.toString(),
        rake: pot.rake,
        totalNano: pot.totalNano.toString(),
        totalTickets: pot.totalTickets,
        players: pot.players,
        minPlayers: pot.minPlayers,
        myTickets: pot.myTickets,
        commitment: pot.commitment,
        participants: pot.participants,
        history: pot.history,
    };
}
function withdrawalView(request) {
    return {
        id: request.id,
        stars: request.stars,
        address: request.address,
        tonNano: request.tonNano,
        starsPerTon: request.starsPerTon,
        status: request.status,
        createdAt: request.createdAt,
        processedAt: request.processedAt ?? null,
        txHash: request.txHash ?? null,
        rejectReason: request.rejectReason ?? null,
        message: request.adminMessage ?? GameService.WITHDRAW_THANKS,
    };
}
function escapeTelegramHtml(value) {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function notifyWithdrawalAdmins(ctx, request) {
    const adminIds = ctx.adminIds ?? [];
    if (!ctx.botToken || adminIds.length === 0)
        return;
    const apiRoot = (ctx.telegramApiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const text = [
        "💸 <b>Новая заявка на вывод</b>",
        "",
        `Заявка: <code>${escapeTelegramHtml(request.id)}</code>`,
        `Игрок: ${escapeTelegramHtml(request.name)} (ID <code>${request.telegramId}</code>)`,
        `Сумма: ${request.stars.toLocaleString("ru-RU")} ⭐`,
        `К выплате: ${fromNano(BigInt(request.tonNano))} TON`,
        `Курс: ${request.starsPerTon} ⭐ = 1 TON`,
        `Адрес: <code>${escapeTelegramHtml(request.address)}</code>`,
        `Текст игроку: ${escapeTelegramHtml(request.adminMessage ?? GameService.WITHDRAW_THANKS)}`,
        "",
        "Оплатить:",
        `<pre>/paid ${escapeTelegramHtml(request.id)}</pre>`,
        "Отклонить:",
        `<pre>/reject ${escapeTelegramHtml(request.id)}</pre>`,
        "Причину бот спросит после команды.",
    ].join("\n");
    await Promise.allSettled(adminIds.map(async (adminId) => {
        try {
            const response = await fetch(`${apiRoot}/bot${ctx.botToken}/sendMessage`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ chat_id: adminId, text, parse_mode: "HTML" }),
            });
            if (!response.ok) {
                console.error(`Вывод: уведомление админа ${adminId} — HTTP ${response.status}`);
            }
        }
        catch (error) {
            console.error(`Вывод: уведомление админа ${adminId} — ${error instanceof Error ? error.message : error}`);
        }
    }));
}
async function notifyPotOvertakes(ctx, notices) {
    if (!ctx.botToken || notices.length === 0)
        return;
    const apiRoot = (ctx.telegramApiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    await Promise.allSettled(notices.map(async (notice) => {
        const text = [
            "🎟 Котёл: тебя обошли!",
            `${notice.buyerName} теперь с ${notice.buyerTickets} бил., а у тебя ${notice.recipientTickets}.`,
            "Успей купить больше — раунд идёт.",
        ].join("\n");
        try {
            const response = await fetch(`${apiRoot}/bot${ctx.botToken}/sendMessage`, {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ chat_id: notice.telegramId, text }),
            });
            if (!response.ok) {
                console.error(`Котёл: уведомление ${notice.telegramId} — HTTP ${response.status}`);
            }
        }
        catch (error) {
            console.error(`Котёл: уведомление ${notice.telegramId} — ${error instanceof Error ? error.message : error}`);
        }
    }));
}
export async function handleApi(req, res, ctx) {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/api/"))
        return false;
    // Статика может жить на другом домене (GitHub Pages) — разрешаем кросс-доменные вызовы.
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
    res.setHeader("access-control-allow-headers", "content-type, x-init-data, x-dev-user");
    res.setHeader("access-control-max-age", "86400");
    if (req.method === "OPTIONS") {
        res.writeHead(204).end();
        return true;
    }
    const initData = String(req.headers["x-init-data"] ?? url.searchParams.get("initData") ?? "");
    let telegramUser = validateInitData(initData, ctx.botToken);
    if (!telegramUser && ctx.allowDev) {
        const devId = String(req.headers["x-dev-user"] ?? url.searchParams.get("devUser") ?? "1");
        telegramUser = { id: Number(devId) || 1, first_name: "Dev" };
    }
    if (!telegramUser) {
        json(res, 401, { error: "Не подтверждена подпись Telegram" });
        return true;
    }
    const user = ctx.service.ensureUser(telegramUser.id, telegramUser.first_name || "Игрок");
    const startParam = parseInitDataParams(initData).get("start_param") ?? telegramUser.start_param ?? "";
    if (startParam.startsWith("friend_")) {
        const inviterId = Number(startParam.slice("friend_".length));
        if (Number.isSafeInteger(inviterId) && inviterId > 0) {
            ctx.service.registerFriendJoin(inviterId, telegramUser.id, telegramUser.first_name || "Игрок");
            ctx.persist();
        }
    }
    try {
        if (req.method === "GET" && url.pathname === "/api/nft-gifts") {
            if (!ctx.botToken) {
                json(res, 503, { error: "Telegram Gifts не подключены" });
                return true;
            }
            const force = url.searchParams.get("refresh") === "1";
            const cached = nftGiftsCache.get(user.telegramId);
            if (!force && cached && Date.now() - cached.at < NFT_GIFTS_CACHE_MS) {
                json(res, 200, cached.payload);
                return true;
            }
            try {
                const payload = await fetchUserNftGifts({
                    botToken: ctx.botToken,
                    apiRoot: ctx.telegramApiRoot,
                    userId: user.telegramId,
                    includeArt: true,
                });
                nftGiftsCache.set(user.telegramId, { at: Date.now(), payload });
                json(res, 200, payload);
            }
            catch (error) {
                console.error("Telegram Gifts:", error instanceof Error ? error.message : error);
                json(res, 502, { error: "Не удалось загрузить NFT-подарки из Telegram" });
            }
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/nft-gifts/prices") {
            if (!ctx.botToken) {
                json(res, 503, { error: "Telegram Gifts не подключены" });
                return true;
            }
            let owned = null;
            const cachedGifts = nftGiftsCache.get(user.telegramId);
            if (cachedGifts && Date.now() - cachedGifts.at < NFT_GIFTS_CACHE_MS) {
                owned = cachedGifts.payload;
            }
            else {
                try {
                    owned = await fetchUserNftGifts({
                        botToken: ctx.botToken,
                        apiRoot: ctx.telegramApiRoot,
                        userId: user.telegramId,
                        includeArt: false,
                    });
                }
                catch (error) {
                    console.error("NFT price gifts:", error instanceof Error ? error.message : error);
                    json(res, 502, { error: "Не удалось загрузить NFT-подарки из Telegram" });
                    return true;
                }
            }
            const eligible = owned.gifts.filter((gift) => !gift.isBlockchain && Boolean(gift.baseName) && gift.number > 0);
            const prices = {};
            const now = Date.now();
            const activeOrders = ctx.service.allNftSellOrders();
            for (let start = 0; start < eligible.length; start += NFT_PRICE_CONCURRENCY) {
                const batch = eligible.slice(start, start + NFT_PRICE_CONCURRENCY);
                await Promise.all(batch.map(async (gift) => {
                    // Если у пользователя уже есть активная заявка, показываем именно её цену:
                    // она совпадёт с тем, что он увидит при открытии продажи.
                    const active = activeOrders.find((order) => order.userId === user.id &&
                        order.giftName === gift.name &&
                        (order.status === "awaiting_transfer" ||
                            (order.status === "quoted" &&
                                order.sourceMarket === TG_GIFTS_SOURCE &&
                                (order.expiresAt === null || order.expiresAt > now))));
                    if (active) {
                        prices[gift.name] = {
                            stars: active.payoutStars,
                            ton: active.payoutStars / active.starsPerTon,
                        };
                        return;
                    }
                    const cacheKey = `${gift.baseName.toLowerCase()}:${gift.number}:${ctx.starsPerTon ?? 200}`;
                    const cached = nftPriceCache.get(cacheKey);
                    if (cached && now - cached.at < NFT_PRICE_CACHE_MS) {
                        prices[gift.name] = { stars: cached.stars, ton: cached.ton };
                        return;
                    }
                    try {
                        const market = await fetchGiftFloorQuote({
                            baseName: gift.baseName,
                            number: gift.number,
                            starsPerTon: ctx.starsPerTon,
                            buybackBps: GameService.GIFT_SELL_RATE_BPS,
                        });
                        const price = {
                            stars: market.payoutStars,
                            ton: market.payoutStars / market.starsPerTon,
                        };
                        nftPriceCache.set(cacheKey, { at: Date.now(), ...price });
                        prices[gift.name] = price;
                    }
                    catch (error) {
                        console.error("Gift floor preview:", gift.baseName, gift.number, error instanceof Error ? error.message : error);
                    }
                }));
            }
            json(res, 200, { prices });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/nft-sell/quote") {
            const connection = requireSellBusiness(ctx, res);
            if (!connection)
                return true;
            const body = await readBody(req);
            const giftName = String(body.giftName ?? "").trim();
            if (!giftName) {
                json(res, 400, { error: "Не указан подарок" });
                return true;
            }
            const existing = ctx.service.activeNftSellOrder(user, giftName);
            if (existing &&
                (existing.status === "awaiting_transfer" || existing.sourceMarket === TG_GIFTS_SOURCE)) {
                json(res, 200, {
                    order: sellOrderView(existing),
                    business: sellBusinessView(connection),
                });
                return true;
            }
            if (!ctx.botToken) {
                json(res, 503, { error: "Telegram не подключён" });
                return true;
            }
            let owned;
            try {
                owned = await fetchUserNftGifts({
                    botToken: ctx.botToken,
                    apiRoot: ctx.telegramApiRoot,
                    userId: user.telegramId,
                    includeArt: false,
                });
            }
            catch (error) {
                console.error("NFT sell ownership:", error instanceof Error ? error.message : error);
                json(res, 502, { error: "Не удалось проверить подарок в Telegram" });
                return true;
            }
            const gift = owned.gifts.find((candidate) => candidate.name === giftName);
            if (!gift) {
                json(res, 409, { error: "Подарок не найден в твоём Telegram-профиле" });
                return true;
            }
            if (gift.isBlockchain) {
                json(res, 409, {
                    error: "Этот подарок из TON-блокчейна — передать его внутри Telegram нельзя.",
                });
                return true;
            }
            if (!gift.baseName || gift.number <= 0) {
                json(res, 409, { error: "У подарка нет данных для оценки" });
                return true;
            }
            let market;
            try {
                market = await fetchGiftFloorQuote({
                    baseName: gift.baseName,
                    number: gift.number,
                    starsPerTon: ctx.starsPerTon,
                    buybackBps: GameService.GIFT_SELL_RATE_BPS,
                });
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                console.error("Gift floor quote:", message);
                json(res, 502, { error: message });
                return true;
            }
            let order;
            try {
                order = ctx.service.createNftSellQuote({
                    user,
                    giftName: gift.name,
                    title: gift.title,
                    baseName: gift.baseName,
                    number: gift.number,
                    model: gift.model,
                    sourceCurrency: market.currency,
                    sourceAmount: market.sourceAmount,
                    sourceMarket: market.market,
                    sourceAt: market.at,
                    starsPerTon: market.starsPerTon,
                    marketStars: market.marketStars,
                    payoutStars: market.payoutStars,
                    ttlMs: NFT_SELL_QUOTE_TTL_MS,
                });
            }
            catch (error) {
                json(res, 409, { error: error instanceof Error ? error.message : String(error) });
                return true;
            }
            ctx.persist();
            json(res, 200, {
                order: sellOrderView(order),
                business: sellBusinessView(connection),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/nft-sell/confirm") {
            const connection = requireSellBusiness(ctx, res);
            if (!connection)
                return true;
            const body = await readBody(req);
            const giftName = String(body.giftName ?? "").trim();
            if (!giftName) {
                json(res, 400, { error: "Не указан подарок" });
                return true;
            }
            try {
                const order = ctx.service.confirmNftSell(user, giftName);
                ctx.persist();
                json(res, 200, {
                    order: sellOrderView(order),
                    business: sellBusinessView(connection),
                });
            }
            catch (error) {
                json(res, 409, { error: error instanceof Error ? error.message : String(error) });
            }
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/nft-sell/check") {
            const connection = requireSellBusiness(ctx, res);
            if (!connection)
                return true;
            if (!ctx.botToken) {
                json(res, 503, { error: "Telegram не подключён" });
                return true;
            }
            const body = await readBody(req);
            const giftName = String(body.giftName ?? "").trim();
            if (!giftName) {
                json(res, 400, { error: "Не указан подарок" });
                return true;
            }
            const order = ctx.service.activeNftSellOrder(user, giftName);
            if (!order) {
                const latest = ctx.service.latestNftSellOrder(user, giftName);
                if (latest?.status === "completed") {
                    json(res, 200, {
                        order: sellOrderView(latest),
                        business: sellBusinessView(connection),
                        state: statePayload(ctx.service, user),
                    });
                    return true;
                }
                json(res, 409, { error: "Активная заявка на продажу не найдена" });
                return true;
            }
            if (order.status !== "awaiting_transfer") {
                json(res, 409, { error: "Сначала подтверди продажу подарка" });
                return true;
            }
            let names;
            try {
                const businessGifts = await fetchBusinessGiftNames({
                    botToken: ctx.botToken,
                    apiRoot: ctx.telegramApiRoot,
                    businessConnectionId: connection.id,
                });
                names = businessGifts.names;
            }
            catch (error) {
                console.error("Business gifts:", error instanceof Error ? error.message : error);
                json(res, 502, { error: "Не удалось проверить подарки Business-аккаунта" });
                return true;
            }
            if (!names.has(giftName)) {
                json(res, 200, {
                    order: sellOrderView(order),
                    business: sellBusinessView(connection),
                });
                return true;
            }
            const completed = ctx.service.completeNftSell(order.id);
            nftGiftsCache.delete(user.telegramId);
            ctx.persist();
            json(res, 200, {
                order: sellOrderView(completed),
                business: sellBusinessView(connection),
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/deposit/stars/invoice") {
            if (!ctx.botToken) {
                json(res, 503, { error: "Telegram не подключён" });
                return true;
            }
            const body = await readBody(req);
            const stars = Number(body.stars ?? 0);
            if (!Number.isInteger(stars) || stars < 1 || stars > GameService.MAX_STARS_DEPOSIT) {
                json(res, 400, { error: `Сумма должна быть от 1 до ${GameService.MAX_STARS_DEPOSIT} ⭐` });
                return true;
            }
            let invoice;
            try {
                invoice = ctx.service.createStarsDeposit(user, stars);
            }
            catch (error) {
                json(res, 400, { error: error instanceof Error ? error.message : String(error) });
                return true;
            }
            try {
                const invoiceUrl = await createStarsInvoiceLink({
                    botToken: ctx.botToken,
                    apiRoot: ctx.telegramApiRoot,
                    payload: invoice.id,
                    title: "Пополнение Rabbit Gifts",
                    description: `Зачисление ${stars} внутренних ⭐ на баланс`,
                    stars,
                });
                ctx.persist();
                json(res, 200, {
                    invoiceId: invoice.id,
                    stars: invoice.stars,
                    url: invoiceUrl,
                });
            }
            catch (error) {
                ctx.service.failStarsDeposit(invoice.id);
                ctx.persist();
                console.error("Stars invoice:", error instanceof Error ? error.message : error);
                json(res, 502, { error: "Не удалось создать счёт Telegram Stars" });
            }
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/deposit/stars/status") {
            const invoiceId = url.searchParams.get("invoiceId") ?? "";
            const invoice = ctx.service.starsDepositForUser(user, invoiceId);
            if (!invoice) {
                json(res, 404, { error: "Счёт на пополнение не найден" });
                return true;
            }
            json(res, 200, {
                invoiceId: invoice.id,
                stars: invoice.stars,
                status: invoice.status,
                ...(invoice.status === "paid" ? { state: statePayload(ctx.service, user) } : {}),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/deposit/ton/config") {
            const address = (ctx.tonDepositAddress ?? "").trim();
            json(res, 200, {
                enabled: Boolean(address),
                address: address || null,
                starsPerTon: ctx.starsPerTon ?? 200,
                minStars: ctx.tonDepositMinStars ?? 100,
                maxStars: ctx.tonDepositMaxStars ?? GameService.MAX_TON_DEPOSIT_STARS,
                network: ctx.tonNetwork ?? "mainnet",
                twaReturnUrl: ctx.twaReturnUrl || null,
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/deposit/ton/intent") {
            const address = (ctx.tonDepositAddress ?? "").trim();
            if (!address) {
                json(res, 503, { error: "TON-пополнение пока не настроено" });
                return true;
            }
            if (!ctx.botToken) {
                json(res, 503, { error: "Сервер не настроен для TON-пополнений" });
                return true;
            }
            const body = await readBody(req);
            const stars = Number(body.stars ?? 0);
            const minStars = ctx.tonDepositMinStars ?? 100;
            const maxStars = ctx.tonDepositMaxStars ?? GameService.MAX_TON_DEPOSIT_STARS;
            if (!Number.isInteger(stars) || stars < minStars || stars > maxStars) {
                json(res, 400, { error: `Сумма должна быть от ${minStars} до ${maxStars} ⭐` });
                return true;
            }
            let deposit;
            try {
                deposit = ctx.service.createTonDeposit(user, stars, ctx.starsPerTon ?? 200);
            }
            catch (error) {
                json(res, 400, { error: error instanceof Error ? error.message : String(error) });
                return true;
            }
            let payload;
            try {
                payload = buildTonCommentPayload(deposit.comment);
            }
            catch {
                ctx.service.failTonDeposit(deposit.id);
                ctx.persist();
                json(res, 500, { error: "Не удалось подготовить TON-перевод" });
                return true;
            }
            ctx.persist();
            json(res, 200, {
                invoiceId: deposit.id,
                stars: deposit.stars,
                amountNano: deposit.amountNano,
                address,
                comment: deposit.comment,
                payload,
                expiresAt: deposit.expiresAt,
                network: ctx.tonNetwork ?? "mainnet",
                starsPerTon: ctx.starsPerTon ?? 200,
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/deposit/ton/status") {
            const invoiceId = url.searchParams.get("invoiceId") ?? "";
            const deposit = ctx.service.tonDepositForUser(user, invoiceId);
            if (!deposit) {
                json(res, 404, { error: "Заявка на TON-пополнение не найдена" });
                return true;
            }
            json(res, 200, {
                invoiceId: deposit.id,
                stars: deposit.stars,
                amountNano: deposit.amountNano,
                status: deposit.status,
                ...(deposit.status === "paid" ? { state: statePayload(ctx.service, user) } : {}),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/withdrawals") {
            json(res, 200, {
                minStars: GameService.WITHDRAW_MIN_STARS,
                cooldownMs: GameService.WITHDRAW_COOLDOWN_MS,
                starsPerTon: ctx.starsPerTon ?? GameService.WITHDRAW_DEFAULT_STARS_PER_TON,
                requests: ctx.service.userWithdrawals(user).map(withdrawalView),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/withdrawals") {
            const body = await readBody(req);
            const stars = Number(body.stars ?? 0);
            const address = String(body.address ?? "");
            let request;
            try {
                request = ctx.service.createWithdrawal(user, stars, address, ctx.starsPerTon ?? GameService.WITHDRAW_DEFAULT_STARS_PER_TON);
            }
            catch (error) {
                json(res, 400, { error: error instanceof Error ? error.message : String(error) });
                return true;
            }
            ctx.persist();
            void notifyWithdrawalAdmins(ctx, request);
            json(res, 200, {
                request: withdrawalView(request),
                minStars: GameService.WITHDRAW_MIN_STARS,
                cooldownMs: GameService.WITHDRAW_COOLDOWN_MS,
                starsPerTon: request.starsPerTon,
                requests: ctx.service.userWithdrawals(user).map(withdrawalView),
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/state") {
            json(res, 200, statePayload(ctx.service, user));
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/wins") {
            const wins = ctx.service.recentWins(20).map((win) => ({
                id: win.id,
                name: win.name,
                game: win.game,
                amountNano: win.amountNano,
                at: win.at,
                mine: win.telegramId === user.telegramId,
            }));
            json(res, 200, { wins });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/dice") {
            const body = await readBody(req);
            const amount = BigInt(String(body.amount ?? "0"));
            const chance = Number(body.chance ?? 0.5);
            if (amount < MIN_DICE_BET) {
                json(res, 400, { error: `Минимальная ставка — ${DICE_MIN_BET_STARS} ⭐` });
                return true;
            }
            const result = ctx.service.playDice(user, amount, chance);
            ctx.persist();
            json(res, 200, {
                result: {
                    win: result.win,
                    roll: result.roll,
                    chance: result.chance,
                    payoutNano: result.payoutNano.toString(),
                    amountNano: result.amountNano.toString(),
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/upgrade") {
            const body = await readBody(req);
            const model = String(body.model ?? "");
            const outcome = ctx.service.playUpgrade(user, model);
            ctx.persist();
            if (!outcome.ok) {
                json(res, 409, { error: outcome.error, state: statePayload(ctx.service, user) });
                return true;
            }
            json(res, 200, {
                result: {
                    win: outcome.outcome.win,
                    chance: outcome.outcome.chance,
                    roll: outcome.outcome.roll,
                    model: outcome.outcome.target.model,
                    priceNano: outcome.outcome.target.priceNano.toString(),
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/gift") {
            try {
                const gift = ctx.service.claimFreeGift(user);
                ctx.persist();
                json(res, 200, {
                    result: { amountNano: gift.amountNano.toString(), nextAt: gift.nextAt },
                    state: statePayload(ctx.service, user),
                });
            }
            catch (error) {
                json(res, 409, {
                    error: error instanceof Error ? error.message : String(error),
                    state: statePayload(ctx.service, user),
                });
            }
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/gifts/rabbit-tap") {
            try {
                const bonus = ctx.service.claimRabbitTapBonus(user);
                ctx.persist();
                json(res, 200, {
                    result: { amountNano: bonus.amountNano.toString() },
                    state: statePayload(ctx.service, user),
                });
            }
            catch (error) {
                json(res, 409, {
                    error: error instanceof Error ? error.message : String(error),
                    state: statePayload(ctx.service, user),
                });
            }
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/gifts/friend") {
            try {
                const gift = ctx.service.claimFriendGift(user);
                ctx.persist();
                json(res, 200, {
                    result: { amountNano: gift.amountNano.toString(), friendId: gift.friendId },
                    state: statePayload(ctx.service, user),
                });
            }
            catch (error) {
                json(res, 409, {
                    error: error instanceof Error ? error.message : String(error),
                    state: statePayload(ctx.service, user),
                });
            }
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/gifts/sell") {
            const body = await readBody(req);
            const itemId = String(body.itemId ?? "");
            const result = ctx.service.sellGift(user, itemId);
            ctx.persist();
            json(res, 200, {
                result: {
                    itemId: result.itemId,
                    model: result.model,
                    priceNano: result.priceNano.toString(),
                    receivedNano: result.receivedNano.toString(),
                    sellRateBps: result.sellRateBps,
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/gifts/exchange") {
            const body = await readBody(req);
            const itemId = String(body.itemId ?? "");
            const targetId = String(body.targetId ?? "");
            const result = ctx.service.exchangeGift(user, itemId, targetId);
            ctx.persist();
            json(res, 200, {
                result: {
                    itemId: result.itemId,
                    itemModel: result.itemModel,
                    itemPriceNano: result.itemPriceNano.toString(),
                    targetId: result.targetId,
                    targetModel: result.targetModel,
                    targetPriceNano: result.targetPriceNano.toString(),
                    differenceNano: result.differenceNano.toString(),
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/boxes") {
            json(res, 200, {
                boxes: ctx.service.boxes().map((box) => ({
                    id: box.id,
                    name: box.name,
                    hint: box.hint,
                    image: box.image,
                    priceNano: box.priceNano.toString(),
                    evNano: Math.round(box.evNano).toString(),
                    chances: box.chances.map((c) => ({
                        model: c.model,
                        chance: c.chance,
                        priceNano: c.priceNano.toString(),
                    })),
                })),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/boxes/open") {
            const body = await readBody(req);
            const boxId = String(body.boxId ?? "");
            const result = ctx.service.openBox(user, boxId);
            ctx.persist();
            json(res, 200, {
                result: {
                    model: result.model,
                    roll: result.roll,
                    priceNano: result.priceNano.toString(),
                    itemId: result.item.id,
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/pot") {
            json(res, 200, potPayload(ctx.service, user));
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/pot/buy") {
            const body = await readBody(req);
            const count = Number(body.count ?? 1);
            const overtakes = ctx.service.buyPotTickets(user, count);
            ctx.persist();
            if (overtakes.length > 0) {
                void notifyPotOvertakes(ctx, overtakes);
            }
            json(res, 200, {
                state: statePayload(ctx.service, user),
                pot: potPayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/plinko") {
            json(res, 200, ctx.service.plinkoTables());
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/plinko") {
            const body = await readBody(req);
            const amount = BigInt(String(body.amount ?? "0"));
            const rows = Number(body.rows ?? 12);
            const result = ctx.service.playPlinko(user, amount, rows);
            ctx.persist();
            json(res, 200, {
                result: {
                    path: result.path,
                    slot: result.slot,
                    multiplier: result.multiplier,
                    payoutNano: result.payoutNano.toString(),
                    amountNano: result.amountNano.toString(),
                    rows: result.rows,
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "GET" && url.pathname === "/api/cases") {
            json(res, 200, {
                cases: ctx.service.cases().map((item) => ({
                    id: item.id,
                    name: item.name,
                    hint: item.hint,
                    priceNano: item.priceNano.toString(),
                    evNano: item.evNano.toString(),
                    rtp: item.rtp,
                    prizes: item.prizes.map((prize) => ({
                        amountNano: prize.amountNano.toString(),
                        chance: prize.chance,
                    })),
                })),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/cases/open") {
            const body = await readBody(req);
            const caseId = String(body.caseId ?? "");
            const result = ctx.service.openCase(user, caseId);
            ctx.persist();
            json(res, 200, {
                result: {
                    caseId: result.caseId,
                    prizeNano: result.prizeNano.toString(),
                    priceNano: result.priceNano.toString(),
                    rtp: result.rtp,
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/coin") {
            const body = await readBody(req);
            const amount = BigInt(String(body.amount ?? "0"));
            const side = String(body.side ?? "heads");
            const result = ctx.service.playCoin(user, amount, side);
            ctx.persist();
            json(res, 200, {
                result: {
                    side: result.side,
                    win: result.win,
                    multiplier: result.multiplier,
                    payoutNano: result.payoutNano.toString(),
                    amountNano: result.amountNano.toString(),
                },
                state: statePayload(ctx.service, user),
            });
            return true;
        }
        json(res, 404, { error: "Неизвестный метод" });
        return true;
    }
    catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("API error:", message);
        json(res, 400, { error: message });
        return true;
    }
}
