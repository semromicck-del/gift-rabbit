/**
 * Шит продажи реального Telegram-подарка:
 * 1) цена по флору и −25%; 2) инструкция перевода на Business-аккаунт;
 * 3) проверка получения и начисление внутренних ⭐.
 */
import { clear, el } from "./dom.js";
import { haptic, openTelegramLink } from "./telegram.js";
let closeCurrent = null;
const MARKET_LABELS = {
    "tg-gifts": "TG Gifts",
    portals: "Portals",
    mrkt: "MRKT",
    telegram: "Telegram",
    fragment: "Fragment",
    getgems: "GetGems",
    tonnel: "Tonnel",
};
function marketLabel(value) {
    const key = value.trim().toLowerCase();
    if (!key)
        return "источник";
    return MARKET_LABELS[key] ?? value.trim();
}
function isFloorPrice(order) {
    return order.sourceMarket === "tg-gifts";
}
function formatNumber(value) {
    const number = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(number))
        return String(value);
    return number.toLocaleString("ru-RU", { maximumFractionDigits: 4 });
}
function formatDate(value) {
    if (!value)
        return "";
    try {
        return new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "short" }).format(new Date(value));
    }
    catch {
        return "";
    }
}
function renderArt(gift) {
    const initial = (gift.model || gift.baseName || "★").trim().charAt(0).toUpperCase() || "★";
    return el("span", {
        class: "nft-sell__art",
        style: {
            background: `linear-gradient(135deg, ${gift.colors.center} 0%, ${gift.colors.edge} 100%)`,
            color: gift.colors.symbol,
        },
    }, gift.art
        ? el("img", { class: "nft-sell__art-img", src: gift.art, alt: "" })
        : el("span", { class: "nft-sell__art-initial" }, initial));
}
export function openNftSellSheet(options) {
    closeCurrent?.();
    const { gift, onOpen, onConfirm, onCheck, onCompleted } = options;
    let mode = "loading";
    let order = null;
    let business = null;
    let error = "";
    let working = false;
    let checking = false;
    let closed = false;
    let completedHandled = false;
    let pollTimer = null;
    let previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overlay = el("div", { class: "reel-overlay gift-trade-overlay nft-sell-overlay" });
    const dialog = el("div", {
        class: "gift-trade nft-sell",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "nft-sell-title",
        tabindex: "-1",
    });
    overlay.append(dialog);
    document.body.append(overlay);
    function stopPolling() {
        if (pollTimer !== null) {
            window.clearTimeout(pollTimer);
            pollTimer = null;
        }
    }
    function cleanup() {
        stopPolling();
        window.removeEventListener("keydown", onKey);
        overlay.remove();
        if (closeCurrent === close)
            closeCurrent = null;
        previousFocus?.focus?.();
    }
    function close() {
        if (working)
            return;
        closed = true;
        cleanup();
    }
    function onKey(event) {
        if (event.key === "Escape")
            close();
    }
    closeCurrent = close;
    window.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (event) => {
        if (event.target === overlay)
            close();
    });
    function header(caption) {
        return el("div", { class: "gift-trade__head" }, el("div", {}, el("div", { class: "gift-trade__caption" }, caption), el("h3", { class: "gift-trade__title", id: "nft-sell-title" }, gift.title)), el("button", {
            class: "gift-trade__close",
            type: "button",
            "aria-label": "Закрыть",
            disabled: working || undefined,
            onClick: close,
        }, "×"));
    }
    function giftSummary() {
        return el("div", { class: "nft-sell__gift" }, renderArt(gift), el("div", { class: "nft-sell__gift-info" }, el("span", { class: "nft-sell__gift-caption" }, "Telegram NFT"), el("span", { class: "nft-sell__gift-meta" }, [gift.model, gift.backdrop].filter(Boolean).join(" · "))));
    }
    function errorBox() {
        return el("div", { class: "gift-trade__error", role: "alert", "aria-live": "assertive" }, error);
    }
    function offerBlock(current, compact = false) {
        return el("div", { class: `nft-sell__offer${compact ? " nft-sell__offer--compact" : ""}` }, el("span", { class: "nft-sell__offer-label" }, "Выкуп за подарок"), el("strong", { class: "nft-sell__offer-value" }, `+${formatNumber(current.payoutStars)} ⭐`), el("span", { class: "nft-sell__offer-sub" }, isFloorPrice(current)
            ? "−25% от минимальной цены (флора)"
            : "−25% от рыночной оценки"));
    }
    function sourceRows(current) {
        const isTon = current.sourceCurrency === "TON";
        const floor = isFloorPrice(current);
        const sale = floor
            ? `${formatNumber(current.sourceAmount)} GRAM`
            : isTon
                ? `${formatNumber(current.sourceAmount)} TON`
                : `${formatNumber(current.sourceAmount)} ⭐`;
        const date = formatDate(current.sourceAt);
        return el("div", { class: "nft-sell__rows" }, el("div", { class: "nft-sell__row" }, el("span", {}, floor ? "Минимальная цена (флор)" : "Последняя продажа"), el("strong", {}, sale)), el("div", { class: "nft-sell__row" }, el("span", {}, floor ? "Оценка по флору" : "Оценка"), el("strong", {}, `${formatNumber(current.marketStars)} ⭐`)), el("div", { class: "nft-sell__row nft-sell__row--muted" }, el("span", {}, floor ? "Источник" : "Маркет"), el("span", {}, [marketLabel(current.sourceMarket), date].filter(Boolean).join(" · "))));
    }
    function renderLoading() {
        dialog.append(header("Выкуп подарка"), giftSummary(), el("div", { class: "nft-sell__loading" }, "Считаем цену по флору…"));
    }
    function renderError() {
        dialog.append(header("Выкуп подарка"), giftSummary(), ...(error ? [errorBox()] : []), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: () => {
                haptic("light");
                void load();
            },
        }, "Попробовать снова"), el("button", {
            class: "btn btn--ghost",
            type: "button",
            onClick: close,
        }, "Закрыть")));
    }
    function renderQuote() {
        if (!order)
            return;
        const current = order;
        const minutes = current.expiresAt
            ? Math.max(1, Math.round((current.expiresAt - current.createdAt) / 60_000))
            : 15;
        dialog.append(header("Цена выкупа"), giftSummary(), offerBlock(current), sourceRows(current), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            disabled: working || undefined,
            onClick: () => {
                haptic("light");
                void confirm();
            },
        }, working ? "Назначаем цену…" : `Продать за ${formatNumber(current.payoutStars)} ⭐`), el("button", {
            class: "nft-sell__link-btn",
            type: "button",
            disabled: working || undefined,
            onClick: close,
        }, "Передумал")), el("p", { class: "gift-trade__note" }, `Цена зафиксирована на ${minutes} мин. После передачи подарок уйдёт из твоего профиля; внутренние ⭐ начислим после проверки.`), ...(error ? [errorBox()] : []), ...(error
            ? [
                el("button", {
                    class: "gift-trade__back",
                    type: "button",
                    disabled: working || undefined,
                    onClick: () => {
                        haptic("light");
                        void load();
                    },
                }, "Запросить цену заново"),
            ]
            : []));
    }
    function renderAwaiting() {
        if (!order)
            return;
        const current = order;
        const accountName = business?.name ?? "Business-аккаунт";
        const accountUsername = business?.username ? `@${business.username}` : "";
        dialog.append(header("Ожидаем перевод"), giftSummary(), offerBlock(current, true), el("div", { class: "nft-sell__account" }, el("span", { class: "nft-sell__account-caption" }, "Business-аккаунт"), el("strong", { class: "nft-sell__account-name" }, accountName), accountUsername ? el("span", { class: "nft-sell__account-username" }, accountUsername) : null, business
            ? el("button", {
                class: "nft-sell__account-link",
                type: "button",
                onClick: () => {
                    haptic("light");
                    openTelegramLink(business.link);
                },
            }, "Открыть аккаунт в Telegram")
            : null), el("ol", { class: "nft-sell__steps" }, el("li", {}, "Открой Business-аккаунт по кнопке выше."), el("li", {}, `В Telegram: Профиль → Подарки → выбери ${current.title} → «Передать» → отправь на этот аккаунт.`), el("li", {}, "Вернись сюда — бот проверит получение и начислит ⭐.")), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            disabled: checking || working || undefined,
            onClick: () => {
                haptic("light");
                void check(true);
            },
        }, checking ? "Проверяем…" : "Проверить получение"), el("button", {
            class: "nft-sell__link-btn",
            type: "button",
            onClick: close,
        }, "Закрыть")), ...(error ? [errorBox()] : []), el("p", { class: "gift-trade__note" }, "Проверяем автоматически, пока окно открыто. Подарок должен быть отправлен именно на этот Business-аккаунт."));
    }
    function renderDone() {
        if (!order)
            return;
        const current = order;
        dialog.append(header("Подарок продан"), el("div", { class: "nft-sell__done" }, el("div", { class: "nft-sell__done-mark", "aria-hidden": "true" }, "✓"), el("strong", { class: "nft-sell__done-sum" }, `+${formatNumber(current.payoutStars)} ⭐`), el("p", { class: "nft-sell__done-text" }, "Звёзды уже на балансе. Подарок передан в Business-аккаунт.")), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: close,
        }, "Готово")));
    }
    function render() {
        if (closed)
            return;
        clear(dialog);
        if (mode === "loading")
            renderLoading();
        else if (mode === "error")
            renderError();
        else if (mode === "quote")
            renderQuote();
        else if (mode === "awaiting")
            renderAwaiting();
        else
            renderDone();
    }
    async function load() {
        if (working)
            return;
        working = true;
        mode = "loading";
        error = "";
        render();
        try {
            const result = await onOpen();
            if (closed)
                return;
            order = result.order;
            business = result.business;
            if (order.status === "awaiting_transfer") {
                mode = "awaiting";
                render();
                schedulePoll(1000);
            }
            else if (order.status === "completed") {
                handleCompleted(order);
            }
            else {
                mode = "quote";
                render();
            }
        }
        catch (reason) {
            if (closed)
                return;
            error = reason instanceof Error ? reason.message : String(reason);
            mode = "error";
            haptic("error");
            render();
        }
        finally {
            working = false;
            if (!closed)
                render();
        }
    }
    async function confirm() {
        if (working)
            return;
        working = true;
        error = "";
        render();
        try {
            const result = await onConfirm();
            if (closed)
                return;
            order = result.order;
            business = result.business;
            mode = "awaiting";
            haptic("success");
            render();
            schedulePoll(1000);
        }
        catch (reason) {
            if (closed)
                return;
            error = reason instanceof Error ? reason.message : String(reason);
            haptic("error");
            render();
        }
        finally {
            working = false;
            if (!closed)
                render();
        }
    }
    function handleCompleted(result) {
        if (completedHandled)
            return;
        completedHandled = true;
        order = result;
        mode = "done";
        error = "";
        stopPolling();
        render();
        onCompleted(result);
        haptic("success");
    }
    async function check(manual) {
        if (!order || checking || mode !== "awaiting")
            return;
        checking = true;
        if (manual) {
            error = "";
            render();
        }
        try {
            const result = await onCheck();
            if (closed)
                return;
            order = result.order;
            business = result.business;
            if (result.completed) {
                handleCompleted(result.order);
                return;
            }
            if (manual) {
                error = "Пока не вижу подарок. Если уже перевёл — подожди пару секунд и попробуй ещё раз.";
                render();
            }
            else if (error) {
                error = "";
                render();
            }
            schedulePoll(5000);
        }
        catch (reason) {
            if (closed)
                return;
            const message = reason instanceof Error ? reason.message : String(reason);
            if (manual) {
                error = message;
                haptic("error");
                render();
            }
            else if (!error) {
                error = message;
                render();
            }
            schedulePoll(5000);
        }
        finally {
            checking = false;
            if (!closed && manual && mode === "awaiting")
                render();
        }
    }
    function schedulePoll(delay) {
        stopPolling();
        if (closed || mode !== "awaiting")
            return;
        pollTimer = window.setTimeout(() => {
            pollTimer = null;
            void check(false);
        }, delay);
    }
    render();
    dialog.focus();
    void load();
}
