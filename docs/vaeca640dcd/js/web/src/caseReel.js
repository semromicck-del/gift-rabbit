/**
 * Рулетка кейса: горизонтальная лента звёзд, которая крутится и
 * останавливается на выпавшем призе. Overlay в body, как у боксов,
 * чтобы перерисовки экрана не сбивали анимацию.
 */
import { el, clear } from "./dom.js";
import { fmt } from "./store.js";
const CELL = 88;
const GAP = 10;
const STEP = CELL + GAP;
// Лента не должна превышать лимит размера слоя на мобильных (~4096 px):
// 34 ячейки * 98 px ≈ 3332 px — весь путь помещается.
const WINNER_INDEX = 24;
const TAIL_CELLS = 9;
const SPIN_MS = 2700;
const STAR = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M12 2.2l3 6.2 6.8.9-5 4.8 1.2 6.8L12 17.6 6 20.9 7.2 14 2.2 9.3 9 8.4z" fill="currentColor"/></svg>';
function cell(amountNano, priceNano) {
    const win = amountNano > priceNano;
    return el("div", { class: `case-reel__cell${win ? " is-win" : " is-lose"}` }, el("div", { class: "case-reel__star", html: STAR }), el("div", { class: "case-reel__value" }, fmt(amountNano)));
}
export function openCaseReel(def) {
    const strip = el("div", { class: "case-reel__strip" });
    for (let i = 0; i < WINNER_INDEX + 1 + TAIL_CELLS; i++) {
        const prize = def.prizes[Math.floor(Math.random() * def.prizes.length)];
        strip.append(cell(prize.amountNano, def.priceNano));
    }
    const windowEl = el("div", { class: "case-reel__window" }, strip, el("div", { class: "case-reel__pointer" }));
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, def.name), windowEl, el("div", { class: "reel__hint" }, `Цена ${fmt(def.priceNano)} GRAM`));
    const overlay = el("div", { class: "reel-overlay" }, el("div", { class: "reel" }, body));
    document.body.append(overlay);
    // центрируем по фактической ширине окна, а не по ширине экрана
    const windowWidth = windowEl.clientWidth || Math.min(window.innerWidth, 480);
    strip.style.paddingLeft = `${Math.max(0, (windowWidth - CELL) / 2)}px`;
    const api = {
        play(prizeNano) {
            const winnerCell = strip.children[WINNER_INDEX];
            const fresh = cell(prizeNano, def.priceNano);
            winnerCell.replaceWith(fresh);
            const offset = WINNER_INDEX * STEP;
            strip.style.transition = "none";
            strip.style.transform = "translate3d(0,0,0)";
            // Двухфазный ход: быстрый разгон, затем длинное мягкое торможение.
            // Только transform — он идёт через GPU и не вызывает перерисовку кадра.
            if (typeof strip.animate === "function") {
                const animation = strip.animate([
                    { transform: "translate3d(0,0,0)", offset: 0, easing: "cubic-bezier(0.3, 0.05, 0.3, 1)" },
                    { transform: `translate3d(${-offset * 0.62}px,0,0)`, offset: 0.42, easing: "cubic-bezier(0.08, 0.55, 0.12, 1)" },
                    { transform: `translate3d(${-offset}px,0,0)`, offset: 1 },
                ], { duration: SPIN_MS, fill: "forwards" });
                return animation.finished
                    .then(() => {
                    strip.style.transform = `translate3d(${-offset}px,0,0)`;
                    animation.cancel();
                })
                    .catch(() => undefined);
            }
            // старые WebView: обычный CSS-переход
            return new Promise((resolve) => {
                requestAnimationFrame(() => {
                    strip.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.08, 0.62, 0.05, 1)`;
                    strip.style.transform = `translate3d(${-offset}px,0,0)`;
                });
                setTimeout(resolve, SPIN_MS + 120);
            });
        },
        showPrize(result) {
            const win = result.prizeNano > result.priceNano;
            clear(body);
            body.append(el("div", { class: "reel__title" }, win ? "Выигрыш!" : "Приз"), el("div", { class: `case-reel__result${win ? " is-win" : " is-lose"}` }, el("div", { class: "case-reel__star case-reel__star--big", html: STAR }), el("div", { class: "case-reel__result-value" }, `${fmt(result.prizeNano)} GRAM`)), el("button", {
                class: "btn btn--primary",
                onClick: () => api.close(),
            }, "Забрать"));
        },
        close() {
            overlay.remove();
        },
    };
    return api;
}
