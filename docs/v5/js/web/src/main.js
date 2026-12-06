import { el, mount, qs } from "./dom.js";
import { game } from "./store.js";
import { renderScreen, tabBar } from "./screens.js";
import { isRealTelegram, telegram } from "./telegram.js";
const GRAM = 1000000000n;
/** Минимум, сколько крутится кубик — чтобы был момент напряжения. */
const MIN_ROLL_MS = 2050;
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
        void store.openBox(boxId);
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
function render() {
    const snapshot = store.getSnapshot();
    if (!snapshot.ready) {
        mount(root, el("div", { class: "screen" }, el("div", { class: "loading" }, el("img", { class: "loading__rabbit", src: "./rabbit.png", alt: "" }), el("div", { class: "loading__text" }, snapshot.error ?? "Загружаем…"))));
        return;
    }
    const children = [renderScreen(snapshot, ui, actions)];
    if (snapshot.error) {
        children.push(el("div", { class: "toast" }, snapshot.error));
    }
    children.push(tabBar(ui.tab, actions));
    mount(root, ...children);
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
