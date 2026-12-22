/**
 * Рыночная оценка unique-подарка по GiftSniper API.
 *
 * Берём последнюю продажу конкретного подарка (coll + number).
 * Цены GiftSniper отдаёт в TON; для внутренних ⭐ используем курс
 * STARS_PER_TON (по умолчанию 200 ⭐ = 1 TON).
 */
const DEFAULT_API_ROOT = "https://giftsniper.com/api/v1";
const COLLECTIONS_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_STARS_PER_TON = 200;
let collectionsCache = null;
function normalise(value) {
    return value.toLowerCase().replace(/[^a-z0-9а-яё]/gi, "");
}
function parseNumber(value) {
    if (typeof value === "number" && Number.isFinite(value))
        return value;
    if (typeof value !== "string")
        return null;
    const cleaned = value
        .replace(/[\s\u00a0]/g, "")
        .replace(/,/g, ".")
        .replace(/[^0-9.+-]/g, "");
    if (!cleaned)
        return null;
    const number = Number(cleaned);
    return Number.isFinite(number) ? number : null;
}
function parseCurrency(value) {
    if (typeof value !== "string")
        return null;
    const upper = value.trim().toUpperCase();
    if (upper === "XTR" || upper === "STARS" || upper === "STAR" || upper === "⭐")
        return "XTR";
    if (upper === "TON" || upper === "TONCOIN" || upper === "GRAM" || upper === "GRAMS")
        return "TON";
    return null;
}
function parseTime(value) {
    if (typeof value === "number" && Number.isFinite(value)) {
        return value < 1e12 ? value * 1000 : value;
    }
    if (typeof value === "string") {
        const numeric = Number(value);
        if (Number.isFinite(numeric) && value.trim() !== "") {
            return numeric < 1e12 ? numeric * 1000 : numeric;
        }
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed))
            return parsed;
    }
    return null;
}
function parseSaleObject(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const record = value;
    const amountKeys = [
        { key: "price_ton", currency: "TON" },
        { key: "priceTon", currency: "TON" },
        { key: "priceTON", currency: "TON" },
        { key: "price_xtr", currency: "XTR" },
        { key: "priceXtr", currency: "XTR" },
        { key: "price_stars", currency: "XTR" },
        { key: "priceStars", currency: "XTR" },
        { key: "stars", currency: "XTR" },
        { key: "price" },
        { key: "sale_price" },
        { key: "salePrice" },
        { key: "last_price" },
        { key: "lastPrice" },
        { key: "amount" },
        { key: "value" },
    ];
    let amount = null;
    let currencyHint = null;
    for (const candidate of amountKeys) {
        const raw = record[candidate.key];
        if (raw === undefined || raw === null)
            continue;
        if (typeof raw === "object" && !Array.isArray(raw)) {
            const nested = raw;
            const nestedAmount = parseNumber(nested.amount ?? nested.value ?? nested.price);
            if (nestedAmount === null)
                continue;
            amount = nestedAmount;
            currencyHint =
                parseCurrency(nested.currency) ??
                    parseCurrency(nested.currency_code) ??
                    candidate.currency ??
                    null;
            break;
        }
        const directCurrency = parseCurrency(raw);
        const numeric = parseNumber(raw);
        if (numeric === null)
            continue;
        amount = numeric;
        const textCurrency = typeof raw === "string" ? parseCurrency(raw.replace(/[-+]?\d[\d\s.,]*/g, "")) : null;
        currencyHint = candidate.currency ?? textCurrency ?? null;
        break;
    }
    if (amount === null || amount <= 0)
        return null;
    const currency = parseCurrency(record.currency) ??
        parseCurrency(record.currency_code) ??
        parseCurrency(record.unit) ??
        parseCurrency(record.denomination) ??
        currencyHint ??
        "TON";
    const marketRaw = record.market ?? record.marketplace ?? record.source ?? record.platform ?? record.exchange;
    const market = typeof marketRaw === "string" && marketRaw.trim() ? marketRaw.trim() : "GiftSniper";
    const at = parseTime(record.at) ??
        parseTime(record.time) ??
        parseTime(record.timestamp) ??
        parseTime(record.ts) ??
        parseTime(record.date) ??
        parseTime(record.sold_at) ??
        parseTime(record.sale_at) ??
        null;
    return { amount, currency, market, at };
}
function collectSaleArrays(root) {
    const arrays = [];
    const seen = new Set();
    const queue = [root];
    while (queue.length > 0) {
        const current = queue.shift();
        if (!current || typeof current !== "object" || seen.has(current))
            continue;
        seen.add(current);
        if (Array.isArray(current)) {
            for (const item of current) {
                if (item && typeof item === "object")
                    queue.push(item);
            }
            continue;
        }
        for (const [key, value] of Object.entries(current)) {
            const lower = key.toLowerCase();
            if (Array.isArray(value) &&
                ["sales", "latest_sales", "last_sales", "sales_history", "recent_sales", "lastsales", "latestsales"].includes(lower)) {
                arrays.push(value);
                continue;
            }
            if (value && typeof value === "object" && !Array.isArray(value)) {
                queue.push(value);
            }
        }
    }
    return arrays;
}
function collectSaleSingles(root) {
    const singles = [];
    const seen = new Set();
    const queue = [root];
    while (queue.length > 0) {
        const current = queue.shift();
        if (!current || typeof current !== "object" || seen.has(current))
            continue;
        seen.add(current);
        if (Array.isArray(current)) {
            for (const item of current) {
                if (item && typeof item === "object")
                    queue.push(item);
            }
            continue;
        }
        for (const [key, value] of Object.entries(current)) {
            const lower = key.toLowerCase();
            if (["last_sale", "latest_sale", "lastsale", "latestsale", "last_resale"].includes(lower) &&
                value &&
                typeof value === "object" &&
                !Array.isArray(value)) {
                singles.push(value);
                continue;
            }
            if (value && typeof value === "object" && !Array.isArray(value)) {
                queue.push(value);
            }
        }
    }
    return singles;
}
function latestSale(data) {
    const candidates = [];
    for (const array of collectSaleArrays(data)) {
        for (const item of array) {
            const sale = parseSaleObject(item);
            if (sale)
                candidates.push(sale);
        }
    }
    for (const single of collectSaleSingles(data)) {
        const sale = parseSaleObject(single);
        if (sale)
            candidates.push(sale);
    }
    if (candidates.length === 0)
        return null;
    const withTime = candidates.filter((candidate) => candidate.at !== null);
    if (withTime.length > 0) {
        withTime.sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
        return withTime[0];
    }
    return candidates[0];
}
async function getCollections(apiRoot, apiKey, fetcher) {
    if (collectionsCache &&
        collectionsCache.apiRoot === apiRoot &&
        collectionsCache.apiKey === apiKey &&
        Date.now() - collectionsCache.at < COLLECTIONS_TTL_MS) {
        return collectionsCache.collections;
    }
    const response = await fetcher(`${apiRoot}/collections`, {
        method: "GET",
        headers: { "x-api-key": apiKey, accept: "application/json", "user-agent": "RabbitGifts/1.0" },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || data.message || `GiftSniper недоступен (HTTP ${response.status})`);
    }
    const root = data.collections ??
        data.result?.collections ??
        data;
    let list = [];
    if (Array.isArray(root))
        list = root;
    else if (root && typeof root === "object") {
        list = Object.entries(root).map(([coll, value]) => {
            if (value && typeof value === "object" && !Array.isArray(value)) {
                return { coll, ...value };
            }
            return { coll, name: String(value ?? coll) };
        });
    }
    const collections = [];
    for (const item of list) {
        if (!item || typeof item !== "object" || Array.isArray(item))
            continue;
        const row = item;
        const collRaw = row.coll ?? row.key ?? row.id ?? row.slug;
        const nameRaw = row.name ?? row.title ?? row.collection ?? row.coll;
        if (typeof collRaw !== "string" || !collRaw.trim())
            continue;
        collections.push({
            coll: collRaw.trim(),
            name: typeof nameRaw === "string" ? nameRaw.trim() : collRaw.trim(),
        });
    }
    collectionsCache = { at: Date.now(), apiRoot, apiKey, collections };
    return collections;
}
async function resolveCollection(apiRoot, apiKey, baseName, fetcher) {
    const collections = await getCollections(apiRoot, apiKey, fetcher);
    const target = normalise(baseName);
    const exact = collections.find((collection) => normalise(collection.name) === target || normalise(collection.coll) === target);
    if (exact)
        return exact.coll;
    const fuzzy = collections.find((collection) => {
        const coll = normalise(collection.coll);
        return coll.length >= 3 && target.includes(coll);
    });
    if (fuzzy)
        return fuzzy.coll;
    throw new Error("Не удалось найти коллекцию подарка в GiftSniper");
}
export async function fetchGiftMarketQuote(options) {
    if (!options.apiKey)
        throw new Error("Оценка выкупа не настроена: нужен GIFTSNIPER_API_KEY");
    const apiRoot = (options.apiRoot || DEFAULT_API_ROOT).replace(/\/+$/, "");
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const starsPerTon = options.starsPerTon && options.starsPerTon > 0 ? options.starsPerTon : DEFAULT_STARS_PER_TON;
    const buybackBps = options.buybackBps ?? 7500;
    const coll = await resolveCollection(apiRoot, options.apiKey, options.baseName, fetcher);
    const giftUrl = `${apiRoot}/gift?coll=${encodeURIComponent(coll)}&n=${encodeURIComponent(String(options.number))}`;
    const response = await fetcher(giftUrl, {
        method: "GET",
        headers: {
            "x-api-key": options.apiKey,
            accept: "application/json",
            "user-agent": "RabbitGifts/1.0",
        },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const body = data;
        throw new Error(body.error || body.message || `GiftSniper недоступен (HTTP ${response.status})`);
    }
    const sale = latestSale(data);
    if (!sale)
        throw new Error("GiftSniper пока не знает продаж этого подарка");
    const marketStars = sale.currency === "XTR" ? Math.floor(sale.amount) : Math.floor(sale.amount * starsPerTon);
    const payoutStars = Math.floor((marketStars * buybackBps) / 10000);
    if (marketStars <= 0 || payoutStars <= 0)
        throw new Error("Рыночная цена подарка слишком мала");
    return {
        currency: sale.currency,
        amount: sale.amount,
        sourceAmount: String(sale.amount),
        market: sale.market,
        at: sale.at,
        starsPerTon,
        marketStars,
        payoutStars,
        buybackBps,
    };
}
