/**
 * Крупная плашка выигрыша. Появляется поверх приложения, сама исчезает,
 * но её можно закрыть кнопкой. Сумма показывается чистой (уже с вычетом ставки).
 */
import { el } from "./dom.js";
import { fmt } from "./store.js";
let activeNode = null;
let hideTimer = null;
let removeTimer = null;
function dismiss(node) {
    if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
    }
    node.classList.remove("is-visible");
    node.classList.add("is-leaving");
    if (removeTimer !== null)
        window.clearTimeout(removeTimer);
    removeTimer = window.setTimeout(() => {
        node.remove();
        if (activeNode === node)
            activeNode = null;
        removeTimer = null;
    }, 240);
}
export function showWinBanner(options) {
    if (options.amountNano <= 0n)
        return;
    if (activeNode) {
        activeNode.remove();
        activeNode = null;
    }
    if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
    }
    if (removeTimer !== null) {
        window.clearTimeout(removeTimer);
        removeTimer = null;
    }
    const meta = options.payoutNano
        ? `${options.game} · выплата ${fmt(options.payoutNano)} ⭐`
        : `${options.game} · чистыми`;
    const close = el("button", {
        class: "win-banner__close",
        type: "button",
        "aria-label": "Закрыть сообщение о выигрыше",
    }, "×");
    const node = el("div", {
        class: "win-banner",
        role: "status",
        "aria-live": "polite",
        "aria-atomic": "true",
    }, el("img", {
        class: "win-banner__star",
        src: "./star.webp",
        alt: "",
        draggable: "false",
        "aria-hidden": "true",
    }), el("div", { class: "win-banner__content" }, el("span", { class: "win-banner__eyebrow" }, "Вы выиграли"), el("strong", { class: "win-banner__amount" }, `+${fmt(options.amountNano)} ⭐`), el("span", { class: "win-banner__meta" }, meta)), close);
    close.addEventListener("click", () => dismiss(node));
    document.body.append(node);
    activeNode = node;
    requestAnimationFrame(() => node.classList.add("is-visible"));
    hideTimer = window.setTimeout(() => dismiss(node), 4200);
}
