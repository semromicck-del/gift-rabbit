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
import { prizeCard } from "./prizeCard.js";
import { haptic } from "./telegram.js";
const LOTTIE_PATH = "./prize-roulette.json";
const LOTTIE_TIMEOUT_MS = 3400;
const CELL = 84;
const GAP = 10;
// Лента не должна превышать лимит размера слоя на мобильных (~4096 px):
// 28 ячеек * 94 px ≈ 2632 px — весь путь помещается.
// Ширина и зазор дополнительно измеряются по DOM, чтобы остановка не
// разъезжалась после смены CSS-размера карточек.
const WINNER_INDEX = 18;
const TAIL_CELLS = 9;
const SPIN_EASING = "cubic-bezier(0.16, 0.55, 0.14, 1)";
const FINISH_EASING = "cubic-bezier(0.22, 0.5, 0.22, 1)";
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
function cell(amountNano, priceNano, extraClass = "") {
    return prizeCard(amountNano, priceNano, `case-reel__cell${extraClass ? " " + extraClass : ""}`);
}
const CHEVRON = (dir) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${dir === "down" ? "M5 9l7 7 7-7" : "M5 15l7-7 7 7"}"/></svg>`;
function prizeView(result, onClose) {
    const win = result.prizeNano > result.priceNano;
    return [
        el("div", { class: "reel__title" }, win ? "Выигрыш!" : "Приз"),
        el("div", { class: "case-reel__result-stage" }, cell(result.prizeNano, result.priceNano, "case-reel__cell--result")),
        el("button", { class: "btn btn--primary", onClick: onClose }, "Забрать"),
    ];
}
// ---------- основной вариант: Lottie ----------
function openLottieCaseReel(def, player) {
    const host = el("div", { class: "case-lottie", id: "case-lottie" });
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, def.name), host, el("div", { class: "reel__hint" }, `Цена ${fmt(def.priceNano)} ★`));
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
    const body = el("div", { class: "reel__body" }, el("div", { class: "reel__title" }, def.name), windowEl, el("div", { class: "reel__hint" }, `Цена ${fmt(def.priceNano)} ★`));
    const overlay = el("div", { class: "reel-overlay" }, el("div", { class: "reel" }, body));
    document.body.append(overlay);
    // Остановка должна попадать ровно в центр окна. Берём фактические
    // размеры из DOM: CSS-размер карточки уже менялся, и константы
    // больше нельзя использовать для расчёта шага.
    const firstCell = strip.children[0];
    const measuredCell = firstCell?.getBoundingClientRect().width ?? 0;
    const cellWidth = measuredCell > 0 ? measuredCell : CELL;
    const stripStyle = getComputedStyle(strip);
    const rawGap = stripStyle.columnGap && stripStyle.columnGap !== "normal"
        ? stripStyle.columnGap
        : stripStyle.gap;
    const gap = Number.parseFloat(rawGap) || GAP;
    const step = cellWidth + gap;
    const windowWidth = windowEl.clientWidth || Math.min(window.innerWidth, 480);
    strip.style.paddingLeft = `${Math.max(0, (windowWidth - cellWidth) / 2)}px`;
    let closed = false;
    const api = {
        play(prizeNano) {
            const winnerCell = strip.children[WINNER_INDEX];
            const fresh = cell(prizeNano, def.priceNano);
            winnerCell.replaceWith(fresh);
            const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
            // Последние 1–2 карточки лента проходит отдельной, очень медленной
            // фазой. Перед этим — короткая пауза, чтобы казалось, будто рулетка
            // почти остановилась. Финальная точка случайная: иногда центр
            // попадает в середину карточки, а иногда — почти на её край.
            const preDistance = reduceMotion ? 0 : Math.random() < 0.45 ? 2 : 1;
            const stopShift = reduceMotion
                ? 0
                : Math.random() < 0.4
                    ? (Math.random() < 0.5 ? -1 : 1) *
                        (0.36 + Math.random() * 0.08) * cellWidth
                    : (Math.random() * 2 - 1) * cellWidth * 0.26;
            const preOffset = (WINNER_INDEX - preDistance) * step;
            const finalOffset = WINNER_INDEX * step + stopShift;
            const spinMs = reduceMotion ? 160 : 2700 + Math.random() * 700;
            const pauseMs = reduceMotion ? 0 : 300 + Math.random() * 220;
            const finishMs = reduceMotion ? 140 : 850 + Math.random() * 350;
            const animateStrip = (from, to, duration, easing) => {
                strip.style.transform = `translate3d(${-from}px,0,0)`;
                const animation = strip.animate([
                    { transform: `translate3d(${-from}px,0,0)` },
                    { transform: `translate3d(${-to}px,0,0)` },
                ], { duration, easing, fill: "forwards" });
                return animation.finished
                    .finally(() => {
                    strip.style.transform = `translate3d(${-to}px,0,0)`;
                    animation.cancel();
                })
                    .then(() => undefined);
            };
            const transitionStrip = (from, to, duration, easing) => {
                strip.style.transition = "none";
                strip.style.transform = `translate3d(${-from}px,0,0)`;
                void strip.offsetWidth;
                return new Promise((resolve) => {
                    requestAnimationFrame(() => {
                        strip.style.transition = `transform ${duration}ms ${easing}`;
                        strip.style.transform = `translate3d(${-to}px,0,0)`;
                    });
                    window.setTimeout(resolve, duration + 80);
                });
            };
            const move = typeof strip.animate === "function" ? animateStrip : transitionStrip;
            return (async () => {
                try {
                    strip.style.transition = "none";
                    strip.style.transform = "translate3d(0,0,0)";
                    await move(0, preOffset, spinMs, SPIN_EASING);
                    if (!reduceMotion) {
                        windowEl.classList.add("is-suspense");
                        haptic("light");
                        await wait(pauseMs);
                    }
                    await move(preOffset, finalOffset, finishMs, FINISH_EASING);
                }
                catch {
                    // Если анимацию прервали закрытием оверлея, просто не даём
                    // промису зависнуть.
                }
                finally {
                    windowEl.classList.remove("is-suspense");
                    strip.style.transition = "";
                }
            })();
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
export function openCaseReel(def, onClose) {
    return openCssCaseReel(def, onClose);
}
