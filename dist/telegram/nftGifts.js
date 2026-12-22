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
    };
}
export async function fetchUserNftGifts(options) {
    if (!options.botToken)
        throw new Error("Telegram Gifts не подключены");
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const url = `${apiRoot}/bot${options.botToken}/getUserGifts`;
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const maxPages = Math.max(1, options.maxPages ?? 10);
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 100));
    const gifts = [];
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
                gifts.push(gift);
        }
        const next = data.result?.next_offset;
        if (!next)
            break;
        offset = next;
        if (page === maxPages - 1)
            incomplete = true;
    }
    return { total: gifts.length, gifts, incomplete };
}
