/**
 * Live-лента выигрышей.
 *
 * Данные живут отдельно от основного состояния: тикер обновляется сам и не
 * перерисовывает игру/поле ставки. После каждого render() лента вставляется
 * под шапкой страницы.
 */
import { el } from "./dom.js";
import { fmt } from "./store.js";
const GAME_LABEL = {
    dice: "Dice",
    plinko: "Плинко",
    coin: "Монетка",
    case: "Кейс",
    pot: "Котёл",
};
let wins = [];
let loaded = false;
let failed = false;
let inFlight = false;
let fetchWins = null;
let onNewWin = null;
let pollTimer = null;
let visibilityListeners = false;
function signature(list) {
    return list.map((win) => `${win.id}:${win.name}:${win.game}:${win.amountNano.toString()}`).join("|");
}
export function startLiveWins(fetcher, onWin) {
    fetchWins = fetcher;
    if (onWin)
        onNewWin = onWin;
    if (pollTimer === null) {
        void pollWins();
        pollTimer = window.setInterval(() => {
            void pollWins();
        }, 5000);
    }
    if (!visibilityListeners) {
        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible")
                void pollWins();
        });
        visibilityListeners = true;
    }
}
async function pollWins() {
    if (inFlight || !fetchWins || document.visibilityState === "hidden")
        return;
    inFlight = true;
    try {
        const next = await fetchWins();
        const wasLoaded = loaded;
        const previousIds = new Set(wins.map((win) => win.id));
        const changed = signature(next) !== signature(wins) || !loaded;
        wins = next;
        loaded = true;
        failed = false;
        if (changed)
            refreshTickers();
        if (wasLoaded && onNewWin) {
            for (const win of next) {
                if (!previousIds.has(win.id) && win.mine)
                    onNewWin(win);
            }
        }
    }
    catch {
        if (!loaded && !failed) {
            failed = true;
            refreshTickers();
        }
    }
    finally {
        inFlight = false;
    }
}
function buildItem(win) {
    return el("span", { class: "live-wins__item" }, el("span", { class: "live-wins__identity" }, el("span", { class: "live-wins__name" }, win.name), el("span", { class: "live-wins__game" }, GAME_LABEL[win.game] ?? "Игра")), el("strong", { class: "live-wins__amount" }, `+${fmt(win.amountNano)} ⭐`));
}
function buildGroup(items, copy = false) {
    return el("div", {
        class: `live-wins__group${copy ? " live-wins__group--copy" : ""}`,
        "aria-hidden": copy ? "true" : undefined,
    }, ...items.map(buildItem));
}
function buildTicker() {
    const root = el("div", {
        class: "live-wins",
        "data-live-wins": "",
        role: "region",
        "aria-label": "Live-выигрыши",
    });
    root.append(el("span", { class: "live-wins__label", "aria-hidden": "true" }, el("span", { class: "live-wins__pulse" }), el("span", { class: "live-wins__live" }, "LIVE")));
    if (wins.length === 0) {
        const text = failed
            ? "Лента временно недоступна"
            : loaded
                ? "Твой выигрыш будет здесь"
                : "Загружаем выигрыши…";
        root.append(el("span", { class: "live-wins__empty" }, text));
        return root;
    }
    // При достаточном количестве записей бесконечно прокручиваем две копии.
    // Если записей мало, показываем статичную полосу с горизонтальным скроллом.
    const animate = wins.length >= 4;
    if (animate)
        root.classList.add("live-wins--scrolling");
    const track = el("div", { class: `live-wins__track${animate ? " is-animated" : ""}` }, buildGroup(wins));
    if (animate) {
        track.append(buildGroup(wins, true));
        track.style.animationDuration = `${Math.max(18, Math.min(42, wins.length * 2.4))}s`;
    }
    root.append(el("div", { class: `live-wins__rail${animate ? "" : " is-scrollable"}` }, track));
    return root;
}
function refreshTickers() {
    for (const node of document.querySelectorAll("[data-live-wins]")) {
        node.replaceWith(buildTicker());
    }
}
/** Вставляет тикер сразу после шапки переданного экрана. */
export function attachLiveWins(screen) {
    if (screen.querySelector("[data-live-wins]"))
        return;
    const header = Array.from(screen.children).find((child) => child.tagName === "HEADER");
    if (!header)
        return;
    header.after(buildTicker());
}
