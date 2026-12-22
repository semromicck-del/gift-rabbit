/**
 * Telegram Bot Payments в Telegram Stars (XTR).
 * Для Stars provider_token не нужен: передаём пустую строку.
 */
export async function createStarsInvoiceLink(options) {
    if (!options.botToken)
        throw new Error("Telegram не подключён");
    if (!Number.isInteger(options.stars) || options.stars < 1 || options.stars > 10_000) {
        throw new Error("Сумма должна быть от 1 до 10000 ⭐");
    }
    const apiRoot = (options.apiRoot || "https://api.telegram.org").replace(/\/+$/, "");
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const response = await fetcher(`${apiRoot}/bot${options.botToken}/createInvoiceLink`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
            title: options.title,
            description: options.description,
            payload: options.payload,
            provider_token: "",
            currency: "XTR",
            prices: [{ label: `${options.stars} Stars`, amount: options.stars }],
        }),
    });
    let data = {};
    try {
        data = ((await response.json()) ?? {});
    }
    catch {
        data = {};
    }
    if (!response.ok || data.ok !== true || typeof data.result !== "string") {
        throw new Error(data.description || `Не удалось создать счёт Telegram Stars (HTTP ${response.status})`);
    }
    return data.result;
}
