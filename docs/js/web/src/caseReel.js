/**
 * Рулетка кейса: горизонтальная лента звёзд, которая крутится и
 * останавливается на выпавшем призе. Overlay в body,
 * чтобы перерисовки экрана не сбивали анимацию.
 *
 * Основной вариант — Lottie (prize-roulette.json).
 * Если библиотека Lottie не загрузилась — запасная лента на CSS.
 */
import { el, clear } from "./dom.js";
import { fmt } from "./store.js";
const LOTTIE_PATH = "./prize-roulette.json";
const LOTTIE_TIMEOUT_MS = 3400;
const CELL = 92;
const GAP = 10;
const STEP = CELL + GAP;
// Лента не должна превышать лимит размера слоя на мобильных (~4096 px):
// 34 ячейки * 98 px ≈ 3332 px — весь путь помещается.
// Меньше путь и больше времени — меньше пикселей на кадр, плавнее движение.
const WINNER_INDEX = 18;
const TAIL_CELLS = 9;
const SPIN_MS = 3200;
const STAR = '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M12 2.2l3 6.2 6.8.9-5 4.8 1.2 6.8L12 17.6 6 20.9 7.2 14 2.2 9.3 9 8.4z" fill="currentColor"/></svg>';
// Готовые иконки для выигрышных призов
const CASE_ICONS = {
    "15": "./case-icons/15.webp",
    "20": "./case-icons/20.webp",
    "25": "./case-icons/25.webp",
    "30": "./case-icons/30.webp",
    "35": "./case-icons/35.webp",
    "40": "./case-icons/40.webp",
    "45": "./case-icons/45.webp",
    "50": "./case-icons/50.webp",
    "100": "./case-icons/100.webp",
    "200": "./case-icons/200.webp",
    "300": "./case-icons/300.webp",
    "400": "./case-icons/400.webp",
};
function iconFor(amountNano) {
    if (amountNano % 1000000000n !== 0n)
        return null;
    return CASE_ICONS[(amountNano / 1000000000n).toString()] ?? null;
}
function cell(amountNano, priceNano) {
    const win = amountNano > priceNano;
    const even = amountNano === priceNano;
    const state = win ? "is-win" : even ? "is-even" : "is-lose";
    const value = fmt(amountNano);
    const star = amountNano < priceNano ? "./star-blue.svg" : "./star.webp";
    return el("div", { class: `case-reel__cell ${state}`, "aria-label": `${value} звёзд` }, el("span", { class: "case-reel__ear case-reel__ear--left", "aria-hidden": "true" }), el("span", { class: "case-reel__ear case-reel__ear--right", "aria-hidden": "true" }), el("img", { class: "case-reel__star", src: star, alt: "", "aria-hidden": "true" }), el("div", { class: `case-reel__value${value.length >= 4 ? " is-long" : ""}` }, value));
}
const CHEVRON = (dir) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${dir === "down" ? "M5 9l7 7 7-7" : "M5 15l7-7 7 7"}"/></svg>`;
function prizeView(result, onClose) {
    const win = result.prizeNano > result.priceNano;
    const icon = iconFor(result.prizeNano);
    return [
        el("div", { class: "reel__title" }, win ? "Выигрыш!" : "Приз"),
        el("div", { class: `case-reel__result${win ? " is-win" : " is-lose"}` }, icon
            ? el("img", { class: "case-reel__result-icon", src: icon, alt: "" })
            : el("div", { class: "case-reel__star case-reel__star--big", html: STAR }), el("div", { class: "case-reel__result-value" }, `${fmt(result.prizeNano)} ⭐`)),
        el("button", { class: "btn btn--primary", onClick: onClose }, "Забрать"),
    ];
}
// ---------- основной вариант: Lottie ----------
function openLottieCaseReel(def, player) {
    const host = el("div", { class: "case-lottie", id: "case-lottie" });
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, def.name), host, el("div", { class: "reel__hint" }, `Цена ${fmt(def.priceNano)} ⭐`));
    const overlay = el("div", { class: "reel-overlay" }, el("div", { class: "reel reel--wide" }, body));
    document.body.append(overlay);
    let animation = null;
    const api = {
        play(_prizeNano) {
            return new Promise((resolve) => {
                let done = false;
                const finish = () => {
                    if (done)
                        return;
                    done = true;
                    resolve();
                };
                animation = player.loadAnimation({
                    container: host,
                    renderer: "svg",
                    loop: false,
                    autoplay: true,
                    path: LOTTIE_PATH,
                });
                animation.setSpeed(1);
                animation.addEventListener?.("complete", finish);
                window.setTimeout(finish, LOTTIE_TIMEOUT_MS);
            });
        },
        showPrize(result) {
            animation?.destroy();
            animation = null;
            clear(body);
            body.append(...prizeView(result, () => api.close()));
        },
        close() {
            animation?.destroy();
            animation = null;
            overlay.remove();
        },
    };
    return api;
}
// ---------- запасной вариант: лента на CSS ----------
function openCssCaseReel(def, onClose) {
    const strip = el("div", { class: "case-reel__strip" });
    for (let i = 0; i < WINNER_INDEX + 1 + TAIL_CELLS; i++) {
        const prize = def.prizes[Math.floor(Math.random() * def.prizes.length)];
        strip.append(cell(prize.amountNano, def.priceNano));
    }
    const windowEl = el("div", { class: "case-reel__window" }, strip, el("div", { class: "case-reel__arrow case-reel__arrow--top", html: CHEVRON("down") }), el("div", { class: "case-reel__arrow case-reel__arrow--bottom", html: CHEVRON("up") }));
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, def.name), windowEl, el("div", { class: "reel__hint" }, `Цена ${fmt(def.priceNano)} ⭐`));
    const overlay = el("div", { class: "reel-overlay" }, el("div", { class: "reel" }, body));
    document.body.append(overlay);
    // центрируем по фактической ширине окна, а не по ширине экрана
    const windowWidth = windowEl.clientWidth || Math.min(window.innerWidth, 480);
    strip.style.paddingLeft = `${Math.max(0, (windowWidth - CELL) / 2)}px`;
    let closed = false;
    const api = {
        play(prizeNano) {
            const winnerCell = strip.children[WINNER_INDEX];
            const fresh = cell(prizeNano, def.priceNano);
            winnerCell.replaceWith(fresh);
            const offset = WINNER_INDEX * STEP;
            strip.style.transition = "none";
            strip.style.transform = "translate3d(0,0,0)";
            // Двухфазный ход: быстрый разгон, затем длинное мягкое торможение.
            if (typeof strip.animate === "function") {
                // Одна плавная кривая на весь полёт: быстрый старт и длинное
                // торможение. Без промежуточных keyframes, чтобы лента не
                // «подкручивалась» в середине.
                const animation = strip.animate([
                    { transform: "translate3d(0,0,0)" },
                    { transform: `translate3d(${-offset}px,0,0)` },
                ], { duration: SPIN_MS, easing: "cubic-bezier(0.22, 0.55, 0.2, 1)", fill: "forwards" });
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
            clear(body);
            body.append(...prizeView(result, () => api.close()));
        },
        close() {
            if (closed)
                return;
            closed = true;
            overlay.remove();
            // Сообщаем экрану, что оверлей закрыт: иначе caseOverlayOpen
            // остаётся true и render() перестаёт реагировать на нижнее меню.
            onClose?.();
        },
    };
    return api;
}
/** Заранее греем картинки иконок (декодирование до анимации). */
export function preloadCaseIcons() {
    for (const src of Object.values(CASE_ICONS)) {
        const img = new Image();
        img.src = src;
    }
}
export function openCaseReel(def, onClose) {
    return openCssCaseReel(def, onClose);
}
