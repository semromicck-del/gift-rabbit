/**
 * Шит «продать боту / обменять» для одного подарка.
 * Вся экономика — на сервере; шит только показывает расчёт и вызывает действия.
 */
import { clear, el } from "./dom.js";
import { fmt } from "./store.js";
import { haptic } from "./telegram.js";
let closeCurrent = null;
export function openGiftTradeSheet(options) {
    closeCurrent?.();
    const { item, stock, sellRateBps, onSell, onExchange } = options;
    const rateBps = BigInt(sellRateBps);
    const saleNano = (item.priceNano * rateBps) / 10000n;
    const sellPercent = Math.round(sellRateBps / 100);
    const targets = stock
        .filter((target) => target.priceNano >= item.priceNano)
        .sort((a, b) => a.priceNano < b.priceNano ? -1 : a.priceNano > b.priceNano ? 1 : a.model.localeCompare(b.model));
    let mode = "choose";
    let selectedId = null;
    let working = false;
    let error = "";
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overlay = el("div", { class: "reel-overlay gift-trade-overlay" });
    const dialog = el("div", {
        class: "gift-trade",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "gift-trade-title",
        tabindex: "-1",
    });
    overlay.append(dialog);
    document.body.append(overlay);
    function onKey(event) {
        if (event.key === "Escape")
            close();
    }
    function finish() {
        window.removeEventListener("keydown", onKey);
        overlay.remove();
        if (closeCurrent === close)
            closeCurrent = null;
        previousFocus?.focus?.();
    }
    function close() {
        if (working)
            return;
        finish();
    }
    closeCurrent = close;
    window.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (event) => {
        if (event.target === overlay)
            close();
    });
    async function run(action) {
        if (working)
            return;
        working = true;
        error = "";
        render();
        try {
            await action();
            working = false;
            haptic("success");
            finish();
        }
        catch (reason) {
            working = false;
            error = reason instanceof Error ? reason.message : String(reason);
            haptic("error");
            render();
        }
    }
    function render() {
        clear(dialog);
        const heading = mode === "choose"
            ? el("div", {}, el("div", { class: "gift-trade__caption" }, "Твой подарок"), el("h3", { class: "gift-trade__title", id: "gift-trade-title" }, item.model))
            : el("div", {}, el("div", { class: "gift-trade__caption" }, "Обмен с ботом"), el("h3", { class: "gift-trade__title", id: "gift-trade-title" }, "Выбери подарок"));
        dialog.append(el("div", { class: "gift-trade__head" }, heading, el("button", { class: "gift-trade__close", type: "button", "aria-label": "Закрыть", onClick: close }, "×")));
        if (mode === "choose") {
            dialog.append(el("p", { class: "gift-trade__quote" }, "Оценка: ", el("strong", {}, `${fmt(item.priceNano)} ⭐`), " · выкуп: ", el("strong", {}, `${fmt(saleNano)} ⭐`)), el("div", { class: "gift-trade__actions" }, el("button", {
                class: "btn btn--primary",
                type: "button",
                disabled: working || undefined,
                onClick: () => void run(onSell),
            }, working ? "Продаём…" : `Продать боту · +${fmt(saleNano)} ⭐`), el("button", {
                class: "btn btn--ghost",
                type: "button",
                disabled: working || undefined,
                onClick: () => {
                    if (working)
                        return;
                    mode = "exchange";
                    selectedId = targets[0]?.id ?? null;
                    error = "";
                    render();
                },
            }, targets.length > 0 ? "Обменять на другой подарок" : "Обменять")), el("p", { class: "gift-trade__note" }, `Выкуп — ${sellPercent}% оценки. Обмен — по полной оценке, разницу доплачиваешь звёздами.`));
        }
        else {
            dialog.append(el("p", { class: "gift-trade__quote" }, "Твой подарок: ", el("strong", {}, `${item.model} · ${fmt(item.priceNano)} ⭐`)));
            if (targets.length === 0) {
                dialog.append(el("div", { class: "gift-trade__empty" }, "У бота пока нет подарков не дешевле твоего."));
            }
            else {
                const list = el("div", { class: "gift-trade__targets" });
                for (const target of targets) {
                    const difference = target.priceNano - item.priceNano;
                    list.append(el("button", {
                        class: `gift-trade__target${target.id === selectedId ? " is-selected" : ""}`,
                        type: "button",
                        "aria-pressed": target.id === selectedId ? "true" : "false",
                        disabled: working || undefined,
                        onClick: () => {
                            if (working)
                                return;
                            selectedId = target.id;
                            error = "";
                            render();
                        },
                    }, el("span", { class: "gift-trade__target-name" }, target.count > 1 ? `${target.model} · ${target.count} шт.` : target.model), el("span", { class: "gift-trade__target-price" }, `${fmt(target.priceNano)} ⭐`), el("span", { class: "gift-trade__target-delta" }, difference === 0n ? "без доплаты" : `доплата ${fmt(difference)} ⭐`)));
                }
                dialog.append(el("div", { class: "field-label gift-trade__label" }, "Подарки бота"), list);
            }
            const selected = targets.find((target) => target.id === selectedId) ?? null;
            const difference = selected ? selected.priceNano - item.priceNano : 0n;
            dialog.append(el("button", {
                class: "btn btn--primary gift-trade__confirm",
                type: "button",
                disabled: working || !selected || undefined,
                onClick: () => {
                    if (working || !selected)
                        return;
                    void run(() => onExchange(selected.id));
                },
            }, working
                ? "Обмениваем…"
                : !selected
                    ? "Выбери подарок"
                    : difference > 0n
                        ? `Обменять · доплатить ${fmt(difference)} ⭐`
                        : "Обменять без доплаты"), el("button", {
                class: "gift-trade__back",
                type: "button",
                disabled: working || undefined,
                onClick: () => {
                    if (working)
                        return;
                    mode = "choose";
                    error = "";
                    render();
                },
            }, "Назад"));
        }
        if (error) {
            dialog.append(el("div", { class: "gift-trade__error", role: "alert", "aria-live": "assertive" }, error));
        }
    }
    render();
    dialog.focus();
}
