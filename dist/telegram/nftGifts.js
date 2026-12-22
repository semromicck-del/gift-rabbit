/**
 * Реальные NFT-подарки пользователя из Telegram Bot API.
 * В профиль попадают только unique-подарки; обычные и сожжённые пропускаем.
 */
const DEFAULT_COLORS = {
    center: "#2F257A",
    edge: "#1B1546",
    symbol: "#FFC93C",
    text: "#FFF6E5",
};
const ART_CACHE_MAX = 400;
const ART_MAX_PER_REQUEST = 30;
const ART_CONCURRENCY = 4;
const artCache = new Map();
function color(value, fallback) {
    if (typeof value !== "number" || !Number.isFinite(value))
        return fallback;
    const hex = (value >>> 0) & 0xffffff;
    return `#${hex.toString(16).padStart(6, "0")}`;
}
function mapUnique(owned) {
    const gift = owned.gift;
    if (!gift || !gift.name || gift.is_burned)
        return null;
    const number = typeof gift.number === "number" ? gift.number : 0;
    const baseName = gift.base_name?.trim() || gift.name;
    const colors = gift.backdrop?.colors;
    const title = number > 0 ? `${baseName} #${number}` : baseName;
    return {
        id: gift.name,
        name: gift.name,
        title,
        number,
        baseName,
        model: gift.model?.name?.trim() || "Telegram Gift",
        modelRarity: gift.model?.rarity ?? null,
        symbol: gift.symbol?.name?.trim() || "",
        backdrop: gift.backdrop?.name?.trim() || "",
        colors: {
            center: color(colors?.center_color, DEFAULT_COLORS.center),
            edge: color(colors?.edge_color, DEFAULT_COLORS.edge),
            symbol: color(colors?.symbol_color, DEFAULT_COLORS.symbol),
            text: color(colors?.text_color, DEFAULT_COLORS.text),
        },
        url: `https://t.me/nft/${encodeURIComponent(gift.name)}`,
        sendDate: typeof owned.send_date === "number" ? owned.send_date : 0,
        isBlockchain: gift.is_from_blockchain === true,
        art: null,
    };
}
function artFileIdOf(owned) {
    const gift = owned.gift;
    const modelSticker = gift?.model?.sticker;
    if (modelSticker?.thumbnail?.file_id)
        return modelSticker.thumbnail.file_id;
    if (modelSticker &&
        modelSticker.is_animated !== true &&
        modelSticker.is_video !== true &&
        modelSticker.file_id) {
        return modelSticker.file_id;
    }
    return gift?.symbol?.sticker?.thumbnail?.file_id;
}
function mimeFromPath(filePath) {
    const clean = filePath.split("?")[0].toLowerCase();
    if (clean.endsWith(".png"))
        return "image/png";
    if (clean.endsWith(".jpg") || clean.endsWith(".jpeg"))
        return "image/jpeg";
    if (clean.endsWith(".gif"))
        return "image/gif";
    if (clean.endsWith(".webp"))
        return "image/webp";
    return "image/jpeg";
}
async function downloadArt(fetcher, apiRoot, botToken, fileId) {
    const fileResponse = await fetcher(`${apiRoot}/bot${botToken}/getFile`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ file_id: fileId }),
    });
    let fileData = {};
    try {
        fileData = ((await fileResponse.json()) ?? {});
    }
    catch {
        fileData = {};
    }
    const filePath = fileData.result?.file_path;
    if (!fileResponse.ok || fileData.ok !== true || !filePath)
        return null;
    const mediaResponse = await fetcher(`${apiRoot}/file/bot${botToken}/${filePath}`, {
        method: "GET",
        headers: {},
        body: "",
    });
    if (!mediaResponse.ok || typeof mediaResponse.arrayBuffer !== "function")
        return null;
    const buffer = await mediaResponse.arrayBuffer();
    return `data:${mimeFromPath(filePath)};base64,${Buffer.from(buffer).toString("base64")}`;
}
async function artForFile(fetcher, apiRoot, botToken, fileId) {
    const cached = artCache.get(fileId);
    if (cached)
        return cached;
    let art = null;
    try {
        art = await downloadArt(fetcher, apiRoot, botToken, fileId);
    }
    catch {
        art = null;
    }
    if (art) {
        if (artCache.size >= ART_CACHE_MAX) {
            const oldest = artCache.keys().next().value;
            if (oldest !== undefined)
                artCache.delete(oldest);
        }
        artCache.set(fileId, art);
    }
    return art;
}
async function attachArt(items, fetcher, apiRoot, botToken) {
    const targets = items.slice(0, ART_MAX_PER_REQUEST).filter((item) => item.artFileId);
    let cursor = 0;
    const worker = async () => {
        for (;;) {
            const index = cursor;
            cursor += 1;
            if (index >= targets.length)
                return;
            const item = targets[index];
            if (!item.artFileId)
                continue;
            const art = await artForFile(fetcher, apiRoot, botToken, item.artFileId);
            if (art)
                item.gift.art = art;
        }
    };
    await Promise.all(Array.from({ length: Math.min(ART_CONCURRENCY, targets.length) }, () => worker()));
}
export async function fetchUserNftGifts(options) {
    if (!options.botToken)
        throw new Error("Telegram Gifts не подключены");
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const url = `${apiRoot}/bot${options.botToken}/getUserGifts`;
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const maxPages = Math.max(1, options.maxPages ?? 10);
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 100));
    const collected = [];
    let offset;
    let incomplete = false;
    for (let page = 0; page < maxPages; page += 1) {
        const body = {
            user_id: options.userId,
            limit: pageSize,
            exclude_unlimited: true,
            exclude_limited_upgradable: true,
            exclude_limited_non_upgradable: true,
            exclude_unique: false,
        };
        if (offset)
            body.offset = offset;
        const response = await fetcher(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
        });
        let data = {};
        try {
            data = ((await response.json()) ?? {});
        }
        catch {
            data = {};
        }
        if (!response.ok || data.ok !== true) {
            throw new Error(data.description || `Не удалось получить Telegram Gifts (HTTP ${response.status})`);
        }
        for (const raw of data.result?.gifts ?? []) {
            if (raw.type !== "unique")
                continue;
            const gift = mapUnique(raw);
            if (gift)
                collected.push({ gift, artFileId: artFileIdOf(raw) });
        }
        const next = data.result?.next_offset;
        if (!next)
            break;
        offset = next;
        if (page === maxPages - 1)
            incomplete = true;
    }
    if (options.includeArt) {
        await attachArt(collected, fetcher, apiRoot, options.botToken);
    }
    const gifts = collected.map((item) => item.gift);
    return { total: gifts.length, gifts, incomplete };
}
