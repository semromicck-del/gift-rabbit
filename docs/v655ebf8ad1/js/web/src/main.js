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
    reset() {
        store.reset();
    },
};
const root = qs("#root");
root.className = "app";
let diceAnimation = null;
let rollingMounted = false;
let mountedTab = null;
let opening = false;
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
function render() {
    const snapshot = store.getSnapshot();
    // Пока кубик крутится, не перерисовываем экран — иначе анимация начнётся заново.
    if (ui.rolling && rollingMounted && ui.tab === mountedTab)
        return;
    if (!snapshot.ready) {
        stopDiceAnimation();
        rollingMounted = false;
        mountedTab = null;
        const media = el("video", {
            class: "loading__media",
            src: "./rabbit-juggling.webm",
            autoplay: "",
            loop: "",
            muted: "",
            playsinline: "",
            preload: "auto",
        });
        media.muted = true;
        media.loop = true;
        void media.play().catch(() => undefined);
        mount(root, el("div", { class: "screen" }, el("div", { class: "loading" }, media, el("div", { class: "loading__text" }, snapshot.error ?? "Загружаем…"))));
        return;
    }
    const children = [renderScreen(snapshot, ui, actions)];
    if (snapshot.error) {
        children.push(el("div", { class: "toast" }, snapshot.error));
    }
    children.push(tabBar(ui.tab, actions));
    stopDiceAnimation();
    mount(root, ...children);
    rollingMounted = ui.rolling;
    mountedTab = ui.tab;
    if (ui.rolling)
        playDiceAnimation();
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
