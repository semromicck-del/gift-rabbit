import { el } from "./dom.js";
import { fmt } from "./store.js";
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
    }, el("span", { class: "case-prize-card__value", "aria-hidden": "true" }, el("span", { class: "case-prize-card__value-star" }, "★"), fmt(amountNano)), el("span", { class: "case-prize-card__star", "aria-hidden": "true" }, isLoss ? "☆" : "★"));
}
