import { el, mount, qs } from "./dom.js";
import { game } from "./store.js";
import { renderScreen, tabBar } from "./screens.js";
import { isRealTelegram, telegram } from "./telegram.js";
const GRAM = 1000000000n;
const ui = {
    tab: "home",
    diceChance: 0.5,
    diceAmount: 5n * GRAM,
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
        store.rollDice(ui.diceAmount, ui.diceChance);
    },
    upgrade(model) {
        store.upgrade(model);
    },
    reset() {
        store.reset();
    },
};
const root = qs("#root");
root.className = "app";
function render() {
    const snapshot = store.getSnapshot();
    const children = [renderScreen(snapshot, ui, actions)];
    if (snapshot.notice) {
        children.push(el("div", { class: "toast" }, snapshot.notice));
    }
    children.push(tabBar(ui.tab, actions));
    mount(root, ...children);
}
store.subscribe(render);
render();
const tg = telegram();
tg.ready();
tg.expand();
tg.setHeaderColor?.("#05060a");
tg.setBackgroundColor?.("#05060a");
if (!isRealTelegram()) {
    console.info("[demo] Telegram WebApp не найден — работаем в браузере с тестовым пользователем");
}
