/**
 * Подарки, которыми управляет подключённый Telegram Business-аккаунт.
 * Нужны для проверки выкупа и временного возврата подарков покупателю.
 */
export async function fetchBusinessUniqueGifts(options) {
    if (!options.botToken)
        throw new Error("Telegram не подключён");
    if (!options.businessConnectionId)
        throw new Error("Business-аккаунт не подключён");
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 100));
    const maxPages = Math.max(1, options.maxPages ?? 10);
    const gifts = [];
    const seen = new Set();
    let total = 0;
    let offset;
    let incomplete = false;
    for (let page = 0; page < maxPages; page += 1) {
        const body = {
            business_connection_id: options.businessConnectionId,
            limit: pageSize,
            exclude_unlimited: true,
            exclude_limited_upgradable: true,
            exclude_limited_non_upgradable: true,
            exclude_unique: false,
        };
        if (offset)
            body.offset = offset;
        const response = await fetcher(`${apiRoot}/bot${options.botToken}/getBusinessAccountGifts`, {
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
            throw new Error(data.description || `Не удалось получить подарки Business-аккаунта (HTTP ${response.status})`);
        }
        for (const raw of data.result?.gifts ?? []) {
            if (raw.type !== "unique" || raw.gift?.is_burned)
                continue;
            const name = raw.gift?.name;
            if (!name)
                continue;
            total += 1;
            if (seen.has(name))
                continue;
            seen.add(name);
            gifts.push({
                name,
                ownedGiftId: typeof raw.owned_gift_id === "string" ? raw.owned_gift_id : "",
                canBeTransferred: raw.can_be_transferred === true,
                transferStarCount: typeof raw.transfer_star_count === "number" && Number.isFinite(raw.transfer_star_count)
                    ? Math.max(0, Math.trunc(raw.transfer_star_count))
                    : 0,
            });
        }
        const next = data.result?.next_offset;
        if (!next)
            break;
        offset = next;
        if (page === maxPages - 1)
            incomplete = true;
    }
    return { gifts, total, incomplete };
}
export async function fetchBusinessGiftNames(options) {
    const result = await fetchBusinessUniqueGifts(options);
    return {
        names: new Set(result.gifts.map((gift) => gift.name)),
        total: result.total,
        incomplete: result.incomplete,
    };
}
export async function transferBusinessGift(options) {
    if (!options.botToken)
        throw new Error("Telegram не подключён");
    if (!options.businessConnectionId)
        throw new Error("Business-аккаунт не подключён");
    if (!options.ownedGiftId)
        throw new Error("У подарка нет owned_gift_id");
    if (!Number.isSafeInteger(options.newOwnerChatId) || options.newOwnerChatId <= 0) {
        throw new Error("Неверный Telegram ID получателя");
    }
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const response = await fetcher(`${apiRoot}/bot${options.botToken}/transferGift`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            business_connection_id: options.businessConnectionId,
            owned_gift_id: options.ownedGiftId,
            new_owner_chat_id: options.newOwnerChatId,
            star_count: Math.max(0, Math.trunc(options.starCount ?? 0)),
        }),
    });
    let data = {};
    try {
        data = ((await response.json()) ?? {});
    }
    catch {
        data = {};
    }
    if (!response.ok || data.ok !== true) {
        throw new Error(data.description || `Telegram не смог передать подарок (HTTP ${response.status})`);
    }
}
