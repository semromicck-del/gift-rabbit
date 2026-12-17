/**
 * Рулетка подарков при открытии бокса.
 * Живёт отдельно от основного рендера: overlay в body, поэтому
 * перерисовки экрана не сбивают анимацию.
 */
import { el, clear } from "./dom.js";
import { fmt } from "./store.js";
const CELL = 96;
const GAP = 10;
const STEP = CELL + GAP;
const WINNER_INDEX = 42;
const SPIN_MS = 3400;
function pickModel(chances) {
    const total = chances.reduce((sum, c) => sum + c.chance, 0) || 1;
    let cursor = Math.random() * total;
    for (const chance of chances) {
        cursor -= chance.chance;
        if (cursor <= 0)
            return chance;
    }
    return chances[chances.length - 1];
}
function cell(chance) {
    return el("div", { class: "reel__cell" }, el("div", { class: "reel__gift" }, "🎁"), el("div", { class: "reel__model" }, chance.model), el("div", { class: "reel__price" }, `${fmt(chance.priceNano)}`));
}
export function openReel(box) {
    const width = Math.min(window.innerWidth, 480);
    const strip = el("div", { class: "reel__strip" });
    const cells = [];
    for (let i = 0; i < WINNER_INDEX + 8; i++) {
        cells.push(pickModel(box.chances));
    }
    cells[WINNER_INDEX] = pickModel(box.chances);
    for (const chance of cells)
        strip.append(cell(chance));
    strip.style.paddingLeft = `${(width - CELL) / 2}px`;
    const windowEl = el("div", { class: "reel__window" }, strip, el("div", { class: "reel__pointer" }));
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, box.name), windowEl, el("div", { class: "reel__hint" }, "Крутим подарки…"));
    const overlay = el("div", { class: "reel-overlay" }, el("div", { class: "reel" }, body));
    document.body.append(overlay);
    const api = {
        play(winner) {
            const winnerChance = box.chances.find((c) => c.model === winner) ?? box.chances[0];
            const winnerCell = strip.children[WINNER_INDEX];
            clear(winnerCell);
            winnerCell.append(el("div", { class: "reel__gift reel__gift--win" }, "🎁"), el("div", { class: "reel__model" }, winnerChance.model), el("div", { class: "reel__price" }, fmt(winnerChance.priceNano)));
            const offset = WINNER_INDEX * STEP;
            return new Promise((resolve) => {
                requestAnimationFrame(() => {
                    strip.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.08, 0.62, 0.05, 1)`;
                    strip.style.transform = `translateX(${-offset}px)`;
                });
                setTimeout(resolve, SPIN_MS + 120);
            });
        },
        showPrize(result) {
            clear(body);
            body.append(el("div", { class: "reel__title" }, "Ваш подарок"), el("div", { class: "reel__prize" }, el("div", { class: "reel__gift reel__gift--win reel__gift--big" }, "🎁"), el("div", { class: "reel__prize-model" }, result.model), el("div", { class: "reel__prize-price" }, `${fmt(result.priceNano)} GRAM`)), el("button", {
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
