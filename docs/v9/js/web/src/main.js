import { el, mount, qs } from "./dom.js";
import { game } from "./store.js";
import { openReel } from "./reel.js";
import { renderScreen, tabBar } from "./screens.js";
import { isRealTelegram, telegram } from "./telegram.js";
const GRAM = 1000000000n;
/** Анимация кролика 2.5 секунды; чуть замедляем и держим паузу до результата. */
const MIN_ROLL_MS = 2750;
const ANIMATION_SPEED = 0.95;
const ui = {
    tab: "home",
    diceChance: 0.5,
    diceAmount: 5n * GRAM,
    rolling: false,
};
const store = game();
const actions = {
    navigate(tab) {
        if (ui.tab === tab)
            return;
        ui.tab = tab;
        window.scrollTo({ top: 0 });
        render();
    },
    setChance(chance) {
        ui.diceChance = chance;
        render();
    },
    setAmount(amount) {
        ui.diceAmount = amount;
        render();
    },
    rollDice() {
        if (ui.rolling)
            return;
        const started = performance.now();
        ui.rolling = true;
        render();
        void store.rollDice(ui.diceAmount, ui.diceChance).then(async () => {
            const elapsed = performance.now() - started;
            if (elapsed < MIN_ROLL_MS) {
                await new Promise((resolve) => setTimeout(resolve, MIN_ROLL_MS - elapsed));
            }
            ui.rolling = false;
            render();
        });
    },
    openBox(boxId) {
        if (opening)
            return;
        const box = store.getSnapshot().boxes.find((b) => b.id === boxId);
        if (!box)
            return;
        opening = true;
        const reel = openReel(box);
        void (async () => {
            try {
                await store.openBox(boxId);
                const snapshot = store.getSnapshot();
                const result = snapshot.lastBox;
                if (!result || snapshot.error) {
                    reel.close();
                    return;
                }
                await reel.play(result.model);
                reel.showPrize(result);
            }
            finally {
                opening = false;
            }
        })();
    },
    upgrade(model) {
        void store.upgrade(model);
    },
    buyPot(count) {
        void store.buyPot(count);
    },
    reset() {
        store.reset();
    },
};
const root = qs("#root");
root.className = "app";
let diceAnimation = null;
let loadingAnimation = null;
let rollingMounted = false;
let mountedTab = null;
let opening = false;
let loadingUntil = 0;
const MIN_LOADING_MS = 2000;
function stopDiceAnimation() {
    if (diceAnimation) {
        diceAnimation.destroy();
        diceAnimation = null;
    }
}
function playDiceAnimation() {
    const container = document.getElementById("dice-anim");
    if (!container)
        return;
    const player = window.lottie;
    if (!player) {
        container.textContent = "🎲";
        container.classList.add("dice-emoji");
        return;
    }
    container.innerHTML = "";
    diceAnimation = player.loadAnimation({
        container,
        renderer: "svg",
        loop: false,
        autoplay: true,
        path: "./running_rabbit.json",
        rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
    });
    diceAnimation.setSpeed(ANIMATION_SPEED);
}
function stopLoadingAnimation() {
    if (loadingAnimation) {
        loadingAnimation.destroy();
        loadingAnimation = null;
    }
}
function playLoadingAnimation() {
    if (loadingAnimation)
        return;
    const container = document.getElementById("loading-anim");
    if (!container)
        return;
    const player = window.lottie;
    if (!player) {
        container.textContent = "🐰";
        return;
    }
    loadingAnimation = player.loadAnimation({
        container,
        renderer: "svg",
        loop: true,
        autoplay: true,
        path: "./rabbit-juggling.json",
        rendererSettings: { preserveAspectRatio: "xMidYMid meet" },
    });
    // Как только первый кадр готов — убираем статичную подложку
    loadingAnimation.addEventListener?.("DOMLoaded", () => {
        document.getElementById("loading-fallback")?.classList.add("is-hidden");
    });
}
function renderLoading(snapshot) {
    const text = snapshot.error ?? "Загружаем…";
    // Экран уже смонтирован — только обновляем подпись, чтобы кролик не мигал.
    const existing = document.getElementById("loading-text");
    if (existing) {
        existing.textContent = text;
        const retry = document.getElementById("loading-retry");
        if (retry)
            retry.style.display = snapshot.error ? "" : "none";
        return;
    }
    stopDiceAnimation();
    rollingMounted = false;
    mountedTab = null;
    const retry = el("button", {
        class: "btn btn--ghost",
        id: "loading-retry",
        onClick: () => {
            loadingUntil = 0;
            void store.init();
        },
    }, "Повторить");
    if (!snapshot.error)
        retry.style.display = "none";
    mount(root, el("div", { class: "screen" }, el("div", { class: "loading" }, el("div", { class: "loading__stage" }, el("img", { class: "loading__fallback", id: "loading-fallback", src: "./rabbit.png", alt: "" }), el("div", { class: "loading__anim", id: "loading-anim" })), el("div", { class: "loading__text", id: "loading-text" }, text), retry)));
    playLoadingAnimation();
}
function render() {
    const snapshot = store.getSnapshot();
    // Пока кубик крутится, не перерисовываем экран — иначе анимация начнётся заново.
    if (ui.rolling && rollingMounted && ui.tab === mountedTab)
        return;
    if (!snapshot.ready) {
        if (!loadingUntil)
            loadingUntil = performance.now() + MIN_LOADING_MS;
        renderLoading(snapshot);
        return;
    }
    // Даём анимации покрутиться хотя бы полтора экрана, а не мигнуть.
    if (performance.now() < loadingUntil) {
        renderLoading(snapshot);
        setTimeout(render, Math.max(30, loadingUntil - performance.now() + 20));
        return;
    }
    const children = [renderScreen(snapshot, ui, actions)];
    if (snapshot.error) {
        children.push(el("div", { class: "toast" }, snapshot.error));
    }
    children.push(tabBar(ui.tab, actions));
    stopDiceAnimation();
    stopLoadingAnimation();
    mount(root, ...children);
    rollingMounted = ui.rolling;
    mountedTab = ui.tab;
    if (ui.rolling)
        playDiceAnimation();
    syncPotPolling();
}
let potTimer = null;
function syncPotPolling() {
    const need = ui.tab === "pot";
    if (need && potTimer === null) {
        void store.loadPot();
        potTimer = window.setInterval(() => {
            void store.loadPot();
        }, 2000);
    }
    else if (!need && potTimer !== null) {
        window.clearInterval(potTimer);
        potTimer = null;
    }
}
store.subscribe(render);
render();
void store.init();
const tg = telegram();
tg.ready();
tg.expand();
tg.setHeaderColor?.("#05060a");
tg.setBackgroundColor?.("#05060a");
if (!isRealTelegram()) {
    console.info("[demo] Telegram WebApp не найден — работаем в браузере");
}
