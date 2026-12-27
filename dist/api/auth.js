/**
 * Проверка подписи Telegram WebApp initData.
 *
 * Алгоритм из документации:
 *   secret = HMAC_SHA256(key="WebAppData", msg=bot_token)
 *   sign   = HMAC_SHA256(key=secret,       msg=data_check_string)
 *   data_check_string = отсортированные "key=value", соединённые \n, без hash
 */
import { hmacSha256Bytes, toHex, utf8 } from "../core/sha256.js";
export function parseInitDataParams(initData) {
    return new URLSearchParams(initData);
}
export function validateInitData(initData, botToken) {
    if (!initData)
        return null;
    const params = new URLSearchParams(initData);
    const hash = params.get("hash");
    if (!hash)
        return null;
    params.delete("hash");
    const dataCheckString = [...params.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, value]) => `${key}=${value}`)
        .join("\n");
    const secret = hmacSha256Bytes(utf8("WebAppData"), utf8(botToken));
    const sign = toHex(hmacSha256Bytes(secret, utf8(dataCheckString)));
    if (sign !== hash)
        return null;
    const rawUser = params.get("user");
    if (!rawUser)
        return null;
    try {
        const parsed = JSON.parse(rawUser);
        if (typeof parsed.id !== "number")
            return null;
        parsed.start_param = params.get("start_param") ?? undefined;
        return parsed;
    }
    catch {
        return null;
    }
}
