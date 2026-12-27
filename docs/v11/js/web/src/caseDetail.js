import { el, snowCap } from "./dom.js";
import { fmt } from "./store.js";
import { prizeCard } from "./prizeCard.js";
/**
 * Тёмное окно кейса по референсу: верхние призы, цена в звёздах,
 * пополнение при нехватке и сетка возможных призов.
 */
export function openCaseDetail(def, balance, actions) {
    const previousOverflow = document.body.style.overflow;
    const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const sorted = [...def.prizes].sort((a, b) => a.amountNano === b.amountNano ? 0 : a.amountNano > b.amountNano ? -1 : 1);
    const featured = sorted.slice(0, 4);
    const affordable = balance >= def.priceNano;
    const shortfall = def.priceNano - balance;
    const averageStars = (Number(def.evNano) / 1_000_000_000).toFixed(2);
    let closed = false;
    const close = () => {
        if (closed)
            return;
        closed = true;
        document.removeEventListener("keydown", onKeyDown);
        overlay.remove();
        document.body.style.overflow = previousOverflow;
        previousActive?.focus?.();
    };
    const onKeyDown = (event) => {
        if (event.key === "Escape")
            close();
    };
    const closeButton = el("button", {
        class: "case-detail__close",
        type: "button",
        "aria-label": "Закрыть окно кейса",
        onClick: close,
    }, "×");
    const priceRow = el("div", { class: "case-detail__price-row" }, el("div", { class: "case-detail__price-cell" }, el("span", { class: "case-detail__price-label" }, "Цена"), el("strong", { class: "case-detail__price-value" }, el("span", { class: "case-detail__price-star", "aria-hidden": "true" }, "★"), " ", fmt(def.priceNano))), el("div", { class: "case-detail__price-cell" }, el("span", { class: "case-detail__price-label" }, affordable ? "Баланс" : "Не хватает"), el("strong", { class: "case-detail__price-value" }, el("span", { class: "case-detail__price-star", "aria-hidden": "true" }, "★"), " ", fmt(affordable ? balance : shortfall))));
    const cta = el("button", {
        class: "case-detail__cta",
        type: "button",
        onClick: () => {
            close();
            if (affordable)
                actions.openCase(def.id);
            else
                actions.openDeposit();
        },
    }, affordable
        ? el("span", { class: "case-detail__cta-content" }, "Открыть за ", el("span", { class: "case-detail__cta-star", "aria-hidden": "true" }, "★"), ` ${fmt(def.priceNano)}`)
        : "Пополнить баланс");
    const modal = el("div", {
        class: "case-detail",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "case-detail-title",
    }, snowCap(4), el("header", { class: "case-detail__head" }, el("h2", { class: "case-detail__title", id: "case-detail-title" }, def.name), closeButton), el("div", { class: "case-detail__featured" }, ...featured.map((prize) => prizeCard(prize.amountNano, def.priceNano, "case-detail__feature"))), el("div", { class: "case-detail__purchase" }, priceRow, el("div", { class: "case-detail__meta" }, `возврат ${(def.rtp * 100).toFixed(0)}%`, el("span", { class: "case-detail__meta-dot", "aria-hidden": "true" }, "·"), `средний ★ ${averageStars}`), cta), el("div", { class: "case-detail__prizes-head" }, el("h3", { class: "case-detail__prizes-title" }, "Возможные призы"), el("span", { class: "case-detail__count" }, String(def.prizes.length))), el("div", { class: "case-detail__prizes" }, ...sorted.map((prize) => prizeCard(prize.amountNano, def.priceNano, "case-detail__prize"))));
    const overlay = el("div", {
        class: "case-detail-overlay",
        onClick: (event) => {
            if (event.target === overlay)
                close();
        },
    }, modal);
    document.body.append(overlay);
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);
    window.setTimeout(() => closeButton.focus(), 0);
}
