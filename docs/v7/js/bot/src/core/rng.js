/**
 * Provably-fair рандом.
 *
 * Схема:
 *  1. Сервер генерирует serverSeed и ПУБЛИКУЕТ его хеш (commitment) до игры.
 *  2. Пользователь даёт свой clientSeed.
 *  3. После раунда сервер раскрывает serverSeed — любой может проверить,
 *     что хеш совпадает, и пересчитать исход.
 *
 * Реализация на чистом TS: одинаково работает в Node и в браузере.
 */
import { hmacSha256Bytes, sha256Hex, utf8 } from "./sha256.js";
export function newServerSeed() {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
/** commitment = SHA256(serverSeed) — публикуется ДО раунда. */
export function commit(serverSeed) {
    return sha256Hex(serverSeed);
}
export function verifyCommitment(serverSeed, commitment) {
    return commit(serverSeed) === commitment;
}
/** Равномерное число [0, 1) из HMAC-SHA256. */
export function rollFloat(ctx) {
    const digest = hmacSha256Bytes(utf8(ctx.serverSeed), utf8(`${ctx.clientSeed}:${ctx.nonce}:${ctx.game}`));
    const view = new DataView(digest.buffer, digest.byteOffset, digest.byteLength);
    return view.getUint32(0) / 0x1_0000_0000;
}
/** Несколько независимых чисел из одного контекста (например, для Mines). */
export function rollFloatAt(ctx, index) {
    return rollFloat({ ...ctx, nonce: ctx.nonce * 1000 + index });
}
export function rollInt(ctx, maxExclusive) {
    return Math.floor(rollFloat(ctx) * maxExclusive);
}
