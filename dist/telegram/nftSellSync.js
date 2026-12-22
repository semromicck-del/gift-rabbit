/**
 * Фоновая сверка заявок на выкуп с подарками Business-аккаунта.
 * Позволяет начислить ⭐, даже если пользователь закрыл мини-апп после перевода.
 */
import { fetchBusinessGiftNames } from "./businessGifts.js";
export async function syncPendingNftSales(options) {
    const pending = options.service.pendingNftSellOrders();
    if (pending.length === 0) {
        return { pending: 0, completed: [], reason: "no-pending" };
    }
    const connection = options.service.activeBusinessConnection();
    if (!connection || !options.botToken) {
        return { pending: pending.length, completed: [], reason: "no-business" };
    }
    const businessGifts = await fetchBusinessGiftNames({
        botToken: options.botToken,
        apiRoot: options.apiRoot,
        businessConnectionId: connection.id,
        fetchImpl: options.fetchImpl,
    });
    const completed = [];
    for (const order of pending) {
        if (!businessGifts.names.has(order.giftName))
            continue;
        completed.push(options.service.completeNftSell(order.id));
    }
    return { pending: pending.length, completed, reason: null };
}
