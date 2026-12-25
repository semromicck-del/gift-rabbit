/**
 * Оценка выкупа по флору Telegram-подарков.
 *
 * Источник — бесплатный дневной JSON TG Gifts (tggifts.com), собранный
 * из публичных страниц Fragment. Ключ API не нужен.
 * Данные: CC BY 4.0, attribution: TG Gifts (tggifts.com).
 * Цены в файле в GRAM (бывший Toncoin). Внутри заявки валюта хранится
 * как TON для совместимости (1 GRAM = 1 TON), в интерфейсе — GRAM.
 *
 * Берём самую низкую актуальную цену коллекции (buy-now флор, а если его
 * нет — timed sale) и вычитаем из неё процент выкупа.
 */
export const TG_GIFTS_SOURCE = "tg-gifts";
export const TG_GIFTS_ATTRIBUTION = "Data: TG Gifts (tggifts.com)";
const DEFAULT_FLOORS_URL = "https://tggifts.com/data/floors-daily.json";
const FLOOR_CACHE_MS = 6 * 60 * 60 * 1000;
const DEFAULT_STARS_PER_TON = 200;
const DEFAULT_BUYBACK_BPS = 7500;
const floorsCache = new Map();
const floorsInflight = new Map();
export function clearGiftFloorCache() {
    floorsCache.clear();
    floorsInflight.clear();
}
function normalise(value) {
    return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
function toNumber(value) {
    if (typeof value === "number" && Number.isFinite(value))
        return value;
    if (typeof value !== "string" || !value.trim())
        return null;
    const number = Number(value.replace(/\s/g, ""));
    return Number.isFinite(number) ? number : null;
}
function parseDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
        return null;
    const at = Date.parse(`${value}T00:00:00Z`);
    if (!Number.isFinite(at))
        return null;
    return { date: value, at };
}
function latestPoint(series) {
    if (!Array.isArray(series))
        return null;
    let latest = null;
    for (const row of series) {
        if (!Array.isArray(row))
            continue;
        const date = parseDate(row[0]);
        const gram = toNumber(row[1]);
        if (!date || gram === null || gram <= 0)
            continue;
        if (!latest || date.at > latest.at || (date.at === latest.at && gram < latest.gram)) {
            latest = { date: date.date, at: date.at, gram };
        }
    }
    return latest;
}
function collectionFloor(collection) {
    const buyNow = latestPoint(collection.days);
    const timed = latestPoint(collection.timed_sale_days);
    if (!buyNow)
        return timed;
    if (!timed)
        return buyNow;
    if (timed.at > buyNow.at)
        return timed;
    if (buyNow.at > timed.at)
        return buyNow;
    return buyNow.gram <= timed.gram ? buyNow : timed;
}
function findCollection(data, baseName) {
    const collections = data.collections ?? {};
    const target = normalise(baseName);
    if (!target)
        return null;
    const variants = new Set([target, target.replace(/s$/, ""), `${target}s`]);
    for (const [slug, collection] of Object.entries(collections)) {
        if (variants.has(normalise(slug)) || variants.has(normalise(collection.name ?? ""))) {
            return collection;
        }
    }
    return null;
}
async function loadFloorData(url, fetchImpl, forceRefresh) {
    const cached = floorsCache.get(url);
    if (!forceRefresh && cached && Date.now() - cached.at < FLOOR_CACHE_MS) {
        return cached.data;
    }
    const pending = floorsInflight.get(url);
    if (pending)
        return pending;
    const fetcher = fetchImpl ?? globalThis.fetch;
    const promise = (async () => {
        const response = await fetcher(url, {
            method: "GET",
            headers: {
                "user-agent": "RabbitGifts/1.0",
                accept: "application/json",
            },
        });
        const data = (await response.json().catch(() => null));
        if (!response.ok) {
            throw new Error(`TG Gifts недоступен (HTTP ${response.status})`);
        }
        if (!data || typeof data !== "object" || !data.collections || typeof data.collections !== "object") {
            throw new Error("TG Gifts вернул некорректные данные");
        }
        floorsCache.set(url, { at: Date.now(), data });
        return data;
    })();
    floorsInflight.set(url, promise);
    try {
        return await promise;
    }
    finally {
        floorsInflight.delete(url);
    }
}
export async function fetchGiftFloorQuote(options) {
    const baseName = options.baseName.trim();
    if (!baseName)
        throw new Error("Не указано название коллекции подарка");
    const apiUrl = (options.floorsUrl || DEFAULT_FLOORS_URL).replace(/\/+$/, "");
    const data = await loadFloorData(apiUrl, options.fetchImpl, Boolean(options.forceRefresh));
    const collection = findCollection(data, baseName);
    if (!collection) {
        throw new Error(`Флор коллекции «${baseName}» не найден в TG Gifts`);
    }
    const point = collectionFloor(collection);
    if (!point) {
        throw new Error(`У коллекции «${baseName}» пока нет флора в TG Gifts`);
    }
    const starsPerTon = options.starsPerTon && options.starsPerTon > 0 ? options.starsPerTon : DEFAULT_STARS_PER_TON;
    const buybackBps = options.buybackBps ?? DEFAULT_BUYBACK_BPS;
    const marketStars = Math.floor(point.gram * starsPerTon);
    const payoutStars = Math.floor((marketStars * buybackBps) / 10000);
    if (marketStars <= 0 || payoutStars <= 0) {
        throw new Error("Флор подарка слишком мал для выкупа");
    }
    return {
        currency: "TON",
        amount: point.gram,
        sourceAmount: String(point.gram),
        market: TG_GIFTS_SOURCE,
        at: point.at,
        starsPerTon,
        marketStars,
        payoutStars,
        buybackBps,
    };
}
