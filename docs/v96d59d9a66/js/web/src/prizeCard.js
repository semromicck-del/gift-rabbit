import { el } from "./dom.js";
import { fmt } from "./store.js";
const STAR_BEANIE = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M12 27c0-9 7-17 18-17s18 8 18 17v3H12z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><path d="M10 28h42v7H10z" fill="#E9512E" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><path d="M24 10c1 5 5 9 11 11" fill="none" stroke="#0E0A24" stroke-width="3" stroke-linecap="round"/></svg>`;
const STAR_GLASSES = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><circle cx="20" cy="36" r="9" fill="none" stroke="#FFF6E5" stroke-width="4"/><circle cx="44" cy="36" r="9" fill="none" stroke="#FFF6E5" stroke-width="4"/><path d="M29 36h6M11 36H6M53 36h5" fill="none" stroke="#FFF6E5" stroke-width="4" stroke-linecap="round"/><circle cx="20" cy="36" r="2.5" fill="#9CC4FF"/><circle cx="44" cy="36" r="2.5" fill="#9CC4FF"/></svg>`;
const STAR_CROWN = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M10 26l8-13 10 9L32 8l4 14 10-9 8 13H10z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><path d="M12 27h40v10H12z" fill="#FFC93C" stroke="#0E0A24" stroke-width="4" stroke-linejoin="round"/><circle cx="32" cy="27" r="3.5" fill="#E9512E"/><circle cx="20" cy="27" r="2" fill="#9CC4FF"/><circle cx="44" cy="27" r="2" fill="#9CC4FF"/></svg>`;
const STAR_SPARKLE = `<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M30 8l5 16 16 5-16 5-5 16-5-16-16-5 16-5 5-16z" fill="#9CC4FF" stroke="#0E0A24" stroke-width="3.5" stroke-linejoin="round"/><path d="M52 8l2 5 5 2-5 2-2 5-2-5-5-2 5-2 2-5z" fill="#FFC93C"/><circle cx="30" cy="34" r="3" fill="#241B5C"/></svg>`;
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
    }, icon ? "" : isLoss ? "☆" : "★"), el("span", { class: "case-prize-card__value" }, fmt(amountNano)), el("span", { class: "case-prize-card__face", "aria-hidden": "true" }));
}
