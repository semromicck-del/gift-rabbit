/**
 * Обёртка над Telegram WebApp API.
 * Внутри Telegram работает настоящий объект, в браузере — совместимая заглушка,
 * чтобы приложение можно было отлаживать обычным способом.
 */
const mockUser = { id: 777_000_001, first_name: "Гость", username: "guest" };
const mockApp = {
    initData: "",
    initDataUnsafe: { user: mockUser },
    colorScheme: "dark",
    ready() { },
    expand() { },
};
let cached = null;
export function telegram() {
    if (cached)
        return cached;
    cached = window.Telegram?.WebApp ?? mockApp;
    return cached;
}
export function telegramUser() {
    return telegram().initDataUnsafe?.user ?? mockUser;
}
export function isRealTelegram() {
    return Boolean(window.Telegram?.WebApp?.initData);
}
export function haptic(kind) {
    const hf = telegram().HapticFeedback;
    if (!hf)
        return;
    if (kind === "success" || kind === "error")
        hf.notificationOccurred(kind);
    else
        hf.impactOccurred(kind);
}
export function openTelegramLink(url) {
    const app = telegram();
    if (app.openTelegramLink) {
        app.openTelegramLink(url);
        return;
    }
    window.open(url, "_blank", "noreferrer");
}
export function openInvoice(url, callback) {
    const app = telegram();
    if (app.openInvoice) {
        app.openInvoice(url, callback);
        return;
    }
    callback?.("failed");
}
