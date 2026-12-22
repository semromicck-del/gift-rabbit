/**
 * Подарки, которыми управляет подключённый Telegram Business-аккаунт.
 * Нужны для проверки, что продавец реально перевёл unique-подарок боту.
 */
export async function fetchBusinessGiftNames(options) {
    if (!options.botToken)
        throw new Error("Telegram не подключён");
    if (!options.businessConnectionId)
        throw new Error("Business-аккаунт не подключён");
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const pageSize = Math.min(100, Math.max(1, options.pageSize ?? 100));
    const maxPages = Math.max(1, options.maxPages ?? 10);
    const received = new Set();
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
            received.add(name);
            total += 1;
        }
        const next = data.result?.next_offset;
        if (!next)
            break;
        offset = next;
        if (page === maxPages - 1)
            incomplete = true;
    }
    return { names: received, total, incomplete };
}
