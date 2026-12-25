/**
 * TON-пополнения: подготовка комментария для TON Connect и проверка
 * входящих переводов через TON Center API.
 */
import { Address, beginCell, Cell } from "@ton/core";
/** Комментарий перевода: snake-строка в ячейке с 32-битным нулевым opcode. */
export function buildTonCommentPayload(comment) {
    return beginCell().storeUint(0, 32).storeStringTail(comment).endCell().toBoc().toString("base64");
}
/** Разобрать текст комментария из BOC тела входящего сообщения. */
export function decodeTonCommentBody(body) {
    if (!body)
        return null;
    try {
        const cell = Cell.fromBase64(body.trim());
        const slice = cell.beginParse();
        if (slice.remainingBits < 32)
            return null;
        if (slice.loadUint(32) !== 0)
            return null;
        return slice.loadStringTail().trim();
    }
    catch {
        return null;
    }
}
function decodeMessageComment(message) {
    const data = message.msg_data;
    if (data?.["@type"] === "msg.dataText" && typeof data.text === "string") {
        return data.text.trim();
    }
    return decodeTonCommentBody(data?.body ?? message.message);
}
function rawAddress(value) {
    try {
        return Address.parse(value).toRawString();
    }
    catch {
        return null;
    }
}
function asTransaction(value) {
    if (!value || typeof value !== "object")
        return null;
    return value;
}
/**
 * Забрать свежие входящие переводы на казначейский адрес и закрыть
 * подходящие pending-заявки. Повторные транзакции не начисляются дважды.
 */
export async function syncPendingTonDeposits(options) {
    const apiUrl = (options.apiUrl || "https://toncenter.com/api/v2").replace(/\/+$/, "");
    const treasury = rawAddress(options.depositAddress);
    if (!treasury)
        throw new Error("Некорректный TON_DEPOSIT_ADDRESS");
    const url = new URL(`${apiUrl}/getTransactions`);
    url.searchParams.set("address", options.depositAddress);
    url.searchParams.set("limit", "50");
    if (options.apiKey)
        url.searchParams.set("api_key", options.apiKey);
    const fetcher = options.fetchImpl ?? globalThis.fetch;
    const response = await fetcher(url.toString(), {
        method: "GET",
        headers: { accept: "application/json" },
    });
    let data = {};
    try {
        data = ((await response.json()) ?? {});
    }
    catch {
        data = {};
    }
    if (!response.ok || data.ok !== true || !Array.isArray(data.result)) {
        throw new Error(data.error || `TON Center недоступен (HTTP ${response.status})`);
    }
    const completed = [];
    const now = options.now?.() ?? Date.now();
    let checked = 0;
    for (const raw of data.result) {
        const transaction = asTransaction(raw);
        const message = transaction?.in_msg;
        if (!transaction || !message || !message.value || !message.destination)
            continue;
        checked += 1;
        if (rawAddress(message.destination) !== treasury)
            continue;
        const comment = decodeMessageComment(message);
        if (!comment)
            continue;
        const deposit = options.service.tonDepositByComment(comment);
        if (!deposit || deposit.status !== "pending")
            continue;
        const value = BigInt(message.value);
        if (value < BigInt(deposit.amountNano))
            continue;
        // Защита от случайного совпадения со старой транзакцией.
        if (typeof transaction.utime === "number" && transaction.utime * 1000 < deposit.createdAt - 120_000) {
            continue;
        }
        const txHash = transaction.transaction_id?.hash ?? transaction.transaction_id?.lt;
        if (!txHash)
            continue;
        try {
            const paid = options.service.markTonDepositPaid(deposit.id, txHash, now, message.source ?? undefined);
            completed.push({ deposit: paid, txHash, source: message.source ?? undefined });
        }
        catch (error) {
            console.error("TON deposit credit:", error instanceof Error ? error.message : error);
        }
    }
    return { checked, completed };
}
