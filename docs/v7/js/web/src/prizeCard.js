import { el } from "./dom.js";
import { fmt } from "./store.js";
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
    }, el("img", {
        class: "case-prize-card__icon",
        src: "./star.webp",
        alt: "",
        loading: "lazy",
        decoding: "async",
    }), el("span", { class: "case-prize-card__value" }, fmt(amountNano)));
}
