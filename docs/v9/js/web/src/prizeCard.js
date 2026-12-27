import { el } from "./dom.js";
import { fmt } from "./store.js";
const STAR_BASE = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 6l7.2 14.6L55 23l-11.5 11.2L46.2 50 32 42.6 17.8 50l2.7-15.8L9 23l15.8-2.4L32 6z" fill="currentColor" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/></svg>`;
const STAR_BEANIE = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 8l6.6 13.5 14.9 2.2-10.8 10.5 2.6 14.8L32 42.4 18.7 49l2.6-14.8L10.5 23.7l14.9-2.2L32 8z" fill="#9CC4FF" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><circle cx="25" cy="28" r="3.6" fill="#0E0A24"/><circle cx="39" cy="28" r="3.6" fill="#0E0A24"/><path d="M25 38c4 3 10 3 14 0" fill="none" stroke="#0E0A24" stroke-width="3" stroke-linecap="round"/></svg>`;
const STAR_GLASSES = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 8l6.6 13.5 14.9 2.2-10.8 10.5 2.6 14.8L32 42.4 18.7 49l2.6-14.8L10.5 23.7l14.9-2.2L32 8z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><circle cx="25" cy="29.5" r="4" fill="none" stroke="#FFF6E5" stroke-width="2.6"/><circle cx="39" cy="29.5" r="4" fill="none" stroke="#FFF6E5" stroke-width="2.6"/><path d="M29 29.5h6" stroke="#FFF6E5" stroke-width="2.6" stroke-linecap="round"/><path d="M26 38c4 3 8 3 12 0" fill="none" stroke="#0E0A24" stroke-width="3" stroke-linecap="round"/></svg>`;
const STAR_CROWN = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 6l7.2 14.6L55 23l-11.5 11.2L46.2 50 32 42.6 17.8 50l2.7-15.8L9 23l15.8-2.4L32 6z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><path d="M20 27l3-6 5 4 4-7 4 7 5-4 3 6-24 0z" fill="#FFF6E5" stroke="#0E0A24" stroke-width="2.8" stroke-linejoin="round"/><circle cx="25" cy="35" r="2.6" fill="#0E0A24"/><circle cx="39" cy="35" r="2.6" fill="#0E0A24"/></svg>`;
const STAR_SPARKLE = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 7l7 14.5L54 24l-11 10.8L45.5 50 32 42.8 18.5 50 20 34.8 9 24l15-2.5L32 7z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><path d="M32 15l3 7 7 2-7 2-3 7-3-7-7-2 7-2 3-7z" fill="#FFF6E5"/><circle cx="25" cy="37" r="2.4" fill="#0E0A24"/><circle cx="39" cy="37" r="2.4" fill="#0E0A24"/><path d="M27 43c3 2 7 2 10 0" fill="none" stroke="#0E0A24" stroke-width="2.6" stroke-linecap="round"/></svg>`;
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
    let icon = "";
    if (tier === "is-tier-loss")
        icon = STAR_BEANIE;
    else if (tier === "is-tier-top")
        icon = STAR_CROWN;
    else if (tier === "is-tier-even")
        icon = STAR_SPARKLE;
    else if (tier === "is-tier-win")
        icon = STAR_GLASSES;
    return el("div", {
        class: `case-prize-card ${state} ${tier}${extraClass ? " " + extraClass : ""}`,
        "aria-label": `${fmt(amountNano)} звёзд`,
    }, el("span", {
        class: `case-prize-card__star${icon ? " case-prize-card__star--art" : ""}`,
        "aria-hidden": "true",
        ...(icon ? { html: icon } : {}),
    }, icon ? "" : isLoss ? "☆" : "★"), el("span", { class: "case-prize-card__spark case-prize-card__spark--one", "aria-hidden": "true", html: STAR_BASE }), el("span", { class: "case-prize-card__spark case-prize-card__spark--two", "aria-hidden": "true", html: STAR_BASE }), el("span", { class: "case-prize-card__spark case-prize-card__spark--three", "aria-hidden": "true", html: STAR_BASE }), el("span", { class: "case-prize-card__value" }, fmt(amountNano)), el("span", { class: "case-prize-card__face", "aria-hidden": "true" }));
}
