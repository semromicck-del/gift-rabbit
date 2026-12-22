/**
 * HTTP API мини-аппа. Игра считается на сервере:
 * клиент не может подкрутить баланс или исход.
 */
import { validateInitData } from "./auth.js";
import { fetchUserNftGifts } from "../telegram/nftGifts.js";
const NFT_GIFTS_CACHE_MS = 60_000;
const nftGiftsCache = new Map();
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
        myTickets: pot.myTickets,
        commitment: pot.commitment,
        participants: pot.participants,
        history: pot.history,
    };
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
        if (req.method === "GET" && url.pathname === "/api/state") {
            json(res, 200, statePayload(ctx.service, user));
            return true;
        }
        if (req.method === "POST" && url.pathname === "/api/dice") {
            const body = await readBody(req);
            const amount = BigInt(String(body.amount ?? "0"));
            const chance = Number(body.chance ?? 0.5);
            if (amount <= 0n) {
                json(res, 400, { error: "Ставка должна быть больше нуля" });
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
            ctx.service.buyPotTickets(user, count);
            ctx.persist();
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
