/**
 * Тонкая обёртка над TON Connect UI.
 * Библиотека подключается отдельным self-hosted UMD-скриптом.
 */
let instance = null;
export function getTonConnect(options) {
    const lib = window.TON_CONNECT_UI;
    if (!lib?.TonConnectUI)
        return null;
    if (!instance) {
        const theme = lib.THEME?.DARK;
        const ctorOptions = {
            manifestUrl: new URL("./tonconnect-manifest.json", window.location.href).href,
            analytics: { mode: "off" },
        };
        if (theme)
            ctorOptions.uiPreferences = { theme };
        if (options.twaReturnUrl) {
            ctorOptions.actionsConfiguration = { twaReturnUrl: options.twaReturnUrl };
        }
        instance = new lib.TonConnectUI(ctorOptions);
        instance.uiOptions = { language: "ru" };
    }
    return instance;
}
export function tonChain(network) {
    return network === "testnet" ? "-3" : "-239";
}
