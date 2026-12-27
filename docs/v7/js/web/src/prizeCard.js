import { el } from "./dom.js";
import { fmt } from "./store.js";
const STAR_FACE = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2.1l2.95 6.05 6.65.92-4.84 4.67 1.18 6.64L12 17.26 5.06 20.38l1.18-6.64L1.4 9.07l6.65-.92L12 2.1z"/><circle cx="9.55" cy="11.05" r="1.15" fill="var(--case-prize-eye, var(--ink))"/><circle cx="14.45" cy="11.05" r="1.15" fill="var(--case-prize-eye, var(--ink))"/><path d="M9.6 14.1c1.2 1.15 3.6 1.15 4.8 0" fill="none" stroke="var(--case-prize-eye, var(--ink))" stroke-width="1.2" stroke-linecap="round"/></svg>`;
/**
 * Карточка приза в новом кейсовом интерфейсе.
 * Значение всегда показывается в звёздах — это валюта мини-аппа.
 */
export function prizeCard(amountNano, priceNano, extraClass = "") {
    const isLoss = amountNano < priceNano;
    const isEven = amountNano === priceNano;
    const state = isLoss ? "is-lose" : isEven ? "is-even" : "is-win";
    let tier = "is-tier-loss";
    if (!isLoss) {
        if (isEven)
            tier = "is-tier-even";
        else if (amountNano >= priceNano * 4n)
            tier = "is-tier-top";
        else
            tier = "is-tier-win";
    }
    return el("div", {
        class: `case-prize-card ${state} ${tier}${extraClass ? " " + extraClass : ""}`,
        "aria-label": `${fmt(amountNano)} звёзд`,
    }, isLoss
        ? el("span", { class: "case-prize-card__mark", "aria-hidden": "true" }, "☆")
        : el("span", { class: "case-prize-card__mark", "aria-hidden": "true", html: STAR_FACE }), el("span", { class: "case-prize-card__value" }, fmt(amountNano)));
}
