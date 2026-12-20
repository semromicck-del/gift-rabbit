/**
 * Экраны мини-аппа. Чистые функции: состояние -> DOM.
 * Никаких фреймворков — только el() и данные из стора.
 */
import { el } from "./dom.js";
import { fmt, percent } from "./store.js";
import { haptic, telegramUser } from "./telegram.js";
const GRAM = 1000000000n;
const ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>`,
    dice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.4" fill="currentColor" stroke="none"/></svg>`,
    upgrade: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`,
    profile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>`,
    box: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 12 3l9 5.5v7L12 21l-9-5.5z"/><path d="M3 8.5 12 14l9-5.5"/><path d="M12 14v7"/></svg>`,
    swords: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20 20 4"/><path d="M14 4h6v6"/><path d="M4 14v6h6"/></svg>`,
    star: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.2l3 6.2 6.8.9-5 4.8 1.2 6.8L12 17.6 6 20.9 7.2 14 2.2 9.3 9 8.4z"/></svg>`,
};
function icon(name) {
    return el("span", { class: "icon", html: ICONS[name] ?? "" });
}
export function tabBar(active, actions) {
    const items = [
        { tab: "home", label: "Главная", icon: "home" },
        { tab: "games", label: "Игры", icon: "dice" },
        { tab: "cases", label: "Кейсы", icon: "star" },
        { tab: "profile", label: "Профиль", icon: "profile" },
    ];
    return el("nav", { class: "tabbar" }, ...items.map((item) => el("button", {
        class: `tabbar__item${item.tab === active ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            actions.navigate(item.tab);
        },
    }, icon(item.icon), el("span", {}, item.label))));
}
function balanceCard(snapshot) {
    return el("section", { class: "balance" }, el("div", { class: "balance__top" }, el("span", { class: "balance__label" }, "Баланс"), el("span", { class: "balance__badge" }, "⭐")), el("div", { class: "balance__value" }, fmt(snapshot.balance)), el("div", { class: "balance__foot" }, el("span", {}, `В игре: ${fmt(snapshot.locked)}`), el("span", { class: "balance__fair" }, `раундов: ${snapshot.nonce}`)));
}
function tile(opts) {
    return el("button", {
        class: `tile${opts.soon ? " is-soon" : ""}${opts.image ? " tile--art" : ""}${opts.className ? " " + opts.className : ""}`,
        onClick: opts.soon ? () => haptic("error") : opts.onClick,
    }, opts.image ? el("img", { class: "tile__art", src: opts.image, alt: "" }) : el("div", { class: "tile__icon" }, icon(opts.iconName)), el("div", { class: "tile__body" }, el("div", { class: "tile__title" }, opts.title), el("div", { class: "tile__sub" }, opts.soon ? "скоро" : opts.subtitle)));
}
export function homeScreen(snapshot, actions) {
    const tgUser = telegramUser();
    const nickname = tgUser.username ? `@${tgUser.username}` : tgUser.first_name || "Игрок";
    const initials = (tgUser.first_name || nickname).trim().slice(0, 2).toUpperCase();
    return el("div", { class: "screen" }, el("header", { class: "topbar" }, el("div", { class: "topbar__brand" }, tgUser.photo_url
        ? el("span", { class: "topbar__avatar" }, el("img", { src: tgUser.photo_url, alt: "" }))
        : el("span", { class: "topbar__avatar topbar__avatar--fallback" }, initials), el("span", { class: "topbar__name" }, nickname)), el("div", { class: "topbar__balance" }, el("span", { class: "topbar__sum" }, fmt(snapshot.balance)), el("span", { class: "topbar__unit" }, "⭐"))), el("section", { class: "hero" }, el("div", {
        class: "hero__art",
        onClick: (event) => {
            haptic("medium");
            const node = event.currentTarget;
            node.classList.remove("is-tapped");
            // перезапуск анимации на повторный тап
            void node.offsetWidth;
            node.classList.add("is-tapped");
            setTimeout(() => node.classList.remove("is-tapped"), 800);
        },
    }, el("img", { src: "./rabbit-hero.webp", alt: "" })), el("div", { class: "hero__body" }, el("h1", { class: "hero__title" }, "Крути.", el("br"), "Забирай."), el("button", {
        class: "btn btn--primary hero__cta",
        onClick: () => {
            haptic("light");
            actions.navigate("games");
        },
    }, "Играть"), el("p", { class: "hero__sub" }, "RTP 88–95%"))), el("div", { class: "tiles tiles--arcade" }, tile({
        title: "Кейсы",
        subtitle: "Звёздные ящики · от 50 ⭐",
        iconName: "star",
        image: "./tiles/cases.webp",
        className: "tile--wide",
        onClick: () => actions.navigate("cases"),
    }), tile({
        title: "Плинко",
        subtitle: "8–12 рядов",
        iconName: "dice",
        image: "./tiles/plinko.webp",
        onClick: () => actions.navigate("plinko"),
    }), tile({
        title: "Монетка",
        subtitle: "орёл или решка",
        iconName: "dice",
        image: "./tiles/coin.webp",
        onClick: () => actions.navigate("coin"),
    }), tile({
        title: "Dice",
        subtitle: "честный бросок",
        iconName: "dice",
        image: "./tiles/dice.webp",
        className: "tile--mini",
        onClick: () => actions.navigate("dice"),
    }), tile({
        title: "Котёл",
        subtitle: "общий банк",
        iconName: "swords",
        className: "tile--mini",
        onClick: () => actions.navigate("pot"),
    }), tile({
        title: "Апгрейдер",
        subtitle: "предмет → предмет",
        iconName: "upgrade",
        className: "tile--mini",
        onClick: () => actions.navigate("upgrade"),
    })));
}
export function gamesScreen(snapshot, actions) {
    const items = [
        { title: "Dice", subtitle: "честный бросок", iconName: "dice", image: "./tiles/dice.webp", tab: "dice" },
        { title: "Плинко", subtitle: "шарик и лунки", iconName: "dice", image: "./tiles/plinko.webp", tab: "plinko" },
        { title: "Монетка", subtitle: "орёл или решка", iconName: "dice", image: "./tiles/coin.webp", tab: "coin" },
        { title: "Боксы", subtitle: "призы из вольта", iconName: "box", tab: "boxes" },
        { title: "Котёл", subtitle: "общий банк", iconName: "swords", tab: "pot" },
        { title: "Апгрейдер", subtitle: "предмет → предмет", iconName: "upgrade", tab: "upgrade" },
    ];
    return el("div", { class: "screen" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Игры"), el("span", { class: "screen__hint" }, "RTP 88–95%")), balanceCard(snapshot), el("div", { class: "tiles tiles--arcade" }, ...items.map((item) => tile({
        title: item.title,
        subtitle: item.subtitle,
        iconName: item.iconName,
        image: item.image,
        onClick: () => actions.navigate(item.tab),
    }))));
}
function cubeFace(cls, dots, red = false) {
    return el("div", { class: `cube__face ${cls}` }, ...dots.map(([row, col]) => el("span", {
        class: `cube__dot${red ? " cube__dot--red" : ""}`,
        style: { gridRow: String(row), gridColumn: String(col) },
    })));
}
function diceCube() {
    // Сюда монтируется Lottie-анимация (bunny_dice.json).
    // Если библиотека не загрузилась — main.ts подставит эмодзи.
    return el("div", { class: "cube-stage" }, el("div", { class: "lottie-dice", id: "dice-anim" }));
}
/** Поле своей ставки + быстрые суммы одним блоком. */
function betControl(value, presets, onChange) {
    const input = el("input", {
        class: "bet__input",
        type: "text",
        inputmode: "decimal",
        autocomplete: "off",
        value: fmt(value),
        "aria-label": "Сумма ставки",
        onChange: (event) => {
            const target = event.target;
            const raw = target.value.replace(",", ".").replace(/[^\d.]/g, "");
            const parsed = Number(raw);
            if (!Number.isFinite(parsed) || parsed <= 0) {
                target.value = fmt(value);
                return;
            }
            // не больше девяти знаков после запятой — точность нано-GRAM
            onChange(BigInt(Math.round(parsed * 1e9)));
        },
    });
    return el("div", { class: "bet" }, el("label", { class: "bet__field" }, input, el("span", { class: "bet__unit" }, "⭐")), el("div", { class: "chips chips--tight" }, ...presets.map((preset) => el("button", {
        class: `chip${preset === value ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            onChange(preset);
        },
    }, fmt(preset)))));
}
export function diceScreen(snapshot, ui, actions) {
    const last = snapshot.lastDice;
    const multiplier = 1 / ui.diceChance * 0.985;
    const rollPercent = last ? last.roll * 100 : 0;
    const chances = [0.5, 0.25, 0.1];
    const amounts = [1n, 5n, 10n, 25n];
    return el("div", { class: "screen" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Dice"), el("span", { class: "screen__hint" }, "RTP 98.5%")), ui.rolling
        ? el("section", { class: "stage stage--rolling" }, el("div", { class: "stage__glow" }), diceCube(), el("div", { class: "stage__threshold stage__threshold--running" }, "Заяц несёт выигрыш"))
        : el("section", { class: `stage${last ? (last.win ? " is-win" : " is-lose") : ""}` }, el("div", { class: "stage__value" }, last ? (last.roll * 100).toFixed(2) : "—"), el("div", { class: "stage__label" }, last ? (last.win ? "победа" : "мимо") : "ожидание броска"), el("div", { class: "meter" }, el("div", { class: "meter__fill", style: { width: `${Math.min(100, rollPercent)}%` } }), el("div", { class: "meter__mark", style: { left: `${ui.diceChance * 100}%` } })), el("div", { class: "stage__threshold" }, `нужно меньше ${(ui.diceChance * 100).toFixed(0)} · выплата ×${multiplier.toFixed(2)}`)), el("div", { class: "field-label" }, "Шанс"), el("div", { class: "segmented" }, ...chances.map((chance) => el("button", {
        class: `segmented__item${chance === ui.diceChance ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            actions.setChance(chance);
        },
    }, `${(chance * 100).toFixed(0)}%`, el("small", {}, `×${(1 / chance * 0.985).toFixed(2)}`)))), el("div", { class: "field-label" }, "Ставка"), betControl(ui.diceAmount, amounts.map((amount) => amount * GRAM), actions.setAmount), el("button", {
        class: "btn btn--primary",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.rollDice();
        },
    }, snapshot.busy ? "Считаем…" : `Бросить · ${fmt(ui.diceAmount)} ⭐`), snapshot.history.length > 0
        ? el("div", { class: "history" }, ...snapshot.history.map((h) => el("span", { class: `history__dot${h.win ? " is-win" : " is-lose"}` }, (h.roll * 100).toFixed(1))))
        : el("div", { class: "history__empty" }, "История появится после первого броска"));
}
function targetChance(stakeNano, targetNano) {
    const raw = (Number(stakeNano) / Number(targetNano)) * 0.94;
    return Math.min(0.95, Math.max(0.01, raw));
}
export function upgradeScreen(snapshot, ui, actions) {
    const stake = snapshot.stake;
    const last = snapshot.lastUpgrade;
    const head = el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Апгрейдер"), el("span", { class: "screen__hint" }, "цели из вольта"));
    const stakeCard = el("section", { class: "swap" }, el("div", { class: "swap__side" }, el("div", { class: "swap__label" }, "Твой предмет"), el("div", { class: "swap__model" }, stake ? stake.model : "—"), el("div", { class: "swap__price" }, stake ? `${fmt(stake.priceNano)} ⭐` : "нет предмета")), el("div", { class: "swap__arrow" }, "→"), el("div", { class: "swap__side swap__side--target" }, el("div", { class: "swap__label" }, "Цель"), el("div", { class: "swap__model" }, last ? last.model : "выбери ниже"), el("div", { class: "swap__price" }, last ? `${fmt(last.priceNano)} ⭐` : "—")));
    const targets = snapshot.targets;
    const targetList = targets.length === 0
        ? el("div", { class: "empty" }, "Свободных целей в вольте нет. Заходи позже.")
        : el("div", { class: "targets" }, ...targets.map((target) => {
            const chance = stake ? targetChance(stake.priceNano, target.priceNano) : 0.01;
            return el("button", {
                class: "target",
                disabled: snapshot.busy || undefined,
                onClick: () => {
                    haptic("medium");
                    actions.upgrade(target.model);
                },
            }, el("div", { class: "target__left" }, el("div", { class: "target__model" }, target.model), el("div", { class: "target__stock" }, `в наличии: ${target.count}`)), el("div", { class: "target__right" }, el("div", { class: "target__price" }, `${fmt(target.priceNano)} ⭐`), el("div", { class: "target__chance" }, percent(chance))));
        }));
    const result = last
        ? el("section", { class: `banner${last.win ? " is-win" : " is-lose"}` }, el("div", { class: "banner__title" }, last.win ? "Апгрейд удался" : "Не повезло"), el("div", { class: "banner__text" }, last.win
            ? `Ты получил ${last.model} · ${fmt(last.priceNano)} ⭐`
            : `Ставка ушла дому, цель вернулась в вольт`))
        : null;
    return el("div", { class: "screen" }, head, stakeCard, result, el("div", { class: "field-label" }, "Выбери цель"), targetList, el("p", { class: "footnote" }, "Шанс = цена предмета ÷ цена цели × 0.94. При любом исходе ставка остаётся дому."));
}
export function profileScreen(snapshot, actions) {
    return el("div", { class: "screen" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Профиль"), el("span", { class: "screen__hint" }, snapshot.name)), balanceCard(snapshot), el("div", { class: "field-label" }, `Мои подарки · ${snapshot.items.length}`), snapshot.items.length === 0
        ? el("div", { class: "empty" }, "Пока пусто. Выиграй первый подарок в апгрейдере.")
        : el("div", { class: "items" }, ...snapshot.items.map((item) => el("div", { class: "item" }, el("div", { class: "item__dot" }), el("div", { class: "item__model" }, item.model), el("div", { class: "item__price" }, `${fmt(item.priceNano)} ⭐`)))), el("section", { class: "note" }, el("div", { class: "note__title" }, "Честность"), el("div", { class: "note__text" }, "Хеш сида, опубликованный до игры:"), el("code", { class: "note__code" }, snapshot.commitment), el("div", { class: "note__text" }, `Сыграно раундов: ${snapshot.nonce}`)), el("button", {
        class: "btn btn--ghost",
        onClick: () => {
            haptic("light");
            actions.reset();
        },
    }, "Сбросить историю"));
}
export function boxesScreen(snapshot, actions) {
    const last = snapshot.lastBox;
    const header = el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Боксы"), el("span", { class: "screen__hint" }, "призы из вольта"));
    const result = last
        ? el("section", { class: "banner is-win" }, el("div", { class: "banner__title" }, `Выпал ${last.model}`), el("div", { class: "banner__text" }, `Подарок уже в профиле · ${fmt(last.priceNano)} ⭐ по рынку`))
        : null;
    const list = snapshot.boxes.length === 0
        ? el("div", { class: "empty" }, "Боксы временно пусты — в вольте нет подарков.")
        : el("div", { class: "box-list" }, ...snapshot.boxes.map((box) => el("section", { class: "box" }, box.image ? el("div", { class: "box__art" }, el("img", { src: `./${box.image}`, alt: "" })) : null, el("div", { class: "box__top" }, el("div", { class: "box__head" }, el("div", {}, el("div", { class: "box__name" }, box.name), el("div", { class: "box__hint" }, box.hint))), el("div", { class: "box__price" }, `${fmt(box.priceNano)} ⭐`)), el("div", { class: "box__chances" }, ...box.chances.map((chance) => el("span", { class: "box__chance" }, `${chance.model} · ${(chance.chance * 100).toFixed(0)}%`))), el("button", {
            class: "btn btn--primary",
            disabled: snapshot.busy || undefined,
            onClick: () => {
                haptic("medium");
                actions.openBox(box.id);
            },
        }, snapshot.busy ? "Открываем…" : `Открыть за ${fmt(box.priceNano)} ⭐`))));
    return el("div", { class: "screen" }, header, balanceCard(snapshot), result, list, el("p", { class: "footnote" }, "Цена бокса считается от среднего содержимого с наценкой дома. Шансы показаны честно."));
}
export function casesScreen(snapshot, actions) {
    const last = snapshot.lastCase;
    const header = el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Кейсы"), el("span", { class: "screen__hint" }, "звёздные ящики"));
    const result = last
        ? el("section", { class: `banner${last.prizeNano > last.priceNano ? " is-win" : " is-lose"}` }, el("div", { class: "banner__title" }, `Выпало ${fmt(last.prizeNano)} ⭐`), el("div", { class: "banner__text" }, last.prizeNano > last.priceNano ? "Больше цены кейса" : "Меньше цены кейса"))
        : null;
    const list = snapshot.cases.length === 0
        ? el("div", { class: "empty" }, "Кейсов пока нет.")
        : el("div", { class: "case-list" }, ...snapshot.cases.map((item) => el("section", { class: "box case" }, el("div", { class: "box__top" }, el("div", { class: "box__head" }, el("div", {}, el("div", { class: "box__name" }, item.name), el("div", { class: "box__hint" }, item.hint))), el("div", { class: "box__price" }, `${fmt(item.priceNano)} ⭐`)), el("div", { class: "case__prizes" }, ...item.prizes.map((prize) => el("span", {
            class: `case__prize${prize.amountNano < item.priceNano ? " is-lose" : prize.amountNano === item.priceNano ? " is-even" : " is-win"}`,
        }, `${fmt(prize.amountNano)}`))), el("div", { class: "box__chances" }, el("span", { class: "box__chance" }, `возврат ${(item.rtp * 100).toFixed(0)}%`), el("span", { class: "box__chance" }, `в среднем ${fmt(item.evNano)} ⭐`)), el("button", {
            class: "btn btn--primary",
            disabled: snapshot.busy || undefined,
            onClick: () => {
                haptic("medium");
                actions.openCase(item.id);
            },
        }, snapshot.busy ? "Крутим…" : `Открыть за ${fmt(item.priceNano)} ⭐`))));
    return el("div", { class: "screen" }, header, balanceCard(snapshot), result, list, el("p", { class: "footnote" }, "Призы распределены по весам: проигрышные выпадают чаще, выигрышные — реже. Шансы и средний возврат показаны на карточке."));
}
export function potScreen(snapshot, actions) {
    const pot = snapshot.pot;
    const header = el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Котёл"), el("span", { class: "screen__hint" }, pot ? `${pot.secondsLeft} сек` : "загрузка"));
    if (!pot) {
        return el("div", { class: "screen" }, header, el("div", { class: "empty" }, "Загружаем котёл…"));
    }
    const tickets = [1, 3, 5, 10];
    const participants = pot.participants.length === 0
        ? el("div", { class: "empty" }, "Пока никого")
        : el("div", { class: "pot__people" }, ...pot.participants.map((person) => el("div", { class: `pot__person${person.name === snapshot.name ? " is-me" : ""}` }, el("span", { class: "pot__person-name" }, person.name), el("span", { class: "pot__person-count" }, `${person.count} бил.`), el("span", { class: "pot__person-share" }, `${(person.share * 100).toFixed(0)}%`))));
    const history = pot.history.length === 0
        ? null
        : el("section", { class: "note" }, el("div", { class: "note__title" }, "Последние розыгрыши"), ...pot.history.map((win) => el("div", { class: "pot__history-row" }, el("span", {}, win.winnerName), el("span", { class: "pot__history-sum" }, `${fmt(BigInt(win.payoutNano))} ⭐`))));
    return el("div", { class: "screen" }, header, el("section", { class: `pot${pot.secondsLeft <= 10 ? " is-ending" : ""}` }, el("div", { class: "pot__label" }, "Общий банк"), el("div", { class: "pot__sum" }, `${fmt(pot.totalNano)} ⭐`), el("div", { class: "pot__meta" }, `${pot.totalTickets} билетов · комиссия ${(pot.rake * 100).toFixed(0)}%`), el("div", { class: "pot__bar" }, ...pot.participants.map((person) => el("div", {
        class: "pot__bar-part",
        style: { width: `${person.share * 100}%` },
        title: person.name,
    }))), el("div", { class: "pot__mine" }, pot.myTickets > 0 ? `У вас билетов: ${pot.myTickets}` : "Вы пока не участвуете")), el("div", { class: "field-label" }, `Билет · ${fmt(pot.ticketPriceNano)} ⭐`), el("div", { class: "chips" }, ...tickets.map((count) => el("button", {
        class: "chip",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.buyPot(count);
        },
    }, `${count} бил.`))), el("div", { class: "field-label" }, "Участники"), participants, history, el("p", { class: "footnote" }, "Победитель забирает весь банк минус комиссия. Шанс пропорционален числу билетов. Если живых игроков нет, в котле участвует дом."));
}
const PLINKO_W = 400;
const PLINKO_TOP = 26;
const PLINKO_BOARD_H = 380;
const PLINKO_SLOT_H = 24;
const PLINKO_SLOTS_GAP = 14;
const SVG_NS = "http://www.w3.org/2000/svg";
function svgNode(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs))
        node.setAttribute(key, String(value));
    return node;
}
function slotColor(value) {
    if (value >= 10)
        return { fill: "#f4c81a", text: "#1a1400" };
    if (value >= 5)
        return { fill: "#d13b3b", text: "#ffffff" };
    if (value >= 2)
        return { fill: "#7c3aed", text: "#ffffff" };
    if (value >= 1)
        return { fill: "#3b4fd8", text: "#ffffff" };
    return { fill: "#2a2f3a", text: "#c9d3e0" };
}
export function plinkoBoard(rows, mults, hitSlot, slotWidth) {
    const slots = Math.max(mults.length, 1);
    const step = PLINKO_W / slots;
    // окно постоянной высоты: треугольник вписывается в него при любом числе рядов
    const height = PLINKO_BOARD_H;
    const top = PLINKO_TOP;
    const slotsY = height - PLINKO_SLOT_H - 16;
    const gap = (slotsY - PLINKO_SLOTS_GAP - top) / rows;
    const pegR = Math.min(5, Math.max(2.6, gap * 0.13));
    const ballR = Math.min(13, Math.max(8, gap * 0.34));
    const svg = svgNode("svg", {
        viewBox: `0 0 ${PLINKO_W} ${height}`,
        class: "plinko__svg",
        preserveAspectRatio: "xMidYMid meet",
    });
    // капсула, из которой выпадает шарик
    svg.append(svgNode("rect", {
        x: PLINKO_W / 2 - 13,
        y: 0,
        width: 26,
        height: 12,
        rx: 5,
        fill: "#cbd5e1",
    }));
    // колы: первый ряд — 3 пина, дальше на один больше (как в игре-референсе)
    for (let row = 0; row < rows; row++) {
        const count = row + 3;
        const y = top + (row + 1) * gap;
        for (let j = 0; j < count; j++) {
            const x = PLINKO_W / 2 + (j - (count - 1) / 2) * step;
            svg.append(svgNode("circle", { cx: x, cy: y, r: pegR, fill: "#94a3b8", opacity: 0.95 }));
        }
    }
    // лунки
    const rectW = Math.max(step - 4, 12);
    for (let i = 0; i < slots; i++) {
        const x = PLINKO_W / 2 + (i - (slots - 1) / 2) * step;
        const colors = slotColor(mults[i]);
        const hit = hitSlot === i;
        svg.append(svgNode("rect", {
            x: x - rectW / 2,
            y: slotsY,
            width: rectW,
            height: PLINKO_SLOT_H,
            rx: 6,
            fill: colors.fill,
            stroke: hit ? "#ffffff" : "rgba(255,255,255,0.10)",
            "stroke-width": hit ? 2 : 1,
        }));
        const label = svgNode("text", {
            x,
            y: slotsY + PLINKO_SLOT_H / 2 + 0.5,
            "text-anchor": "middle",
            "dominant-baseline": "middle",
            fill: colors.text,
            "font-size": slotWidth,
            "font-weight": 700,
        });
        label.textContent = `${mults[i]}`;
        svg.append(label);
    }
    // шарик — заяц в синем круге
    const clipId = "plinko-ball-clip";
    const defs = svgNode("defs", {});
    const clip = svgNode("clipPath", { id: clipId });
    clip.append(svgNode("circle", { cx: 0, cy: 0, r: ballR }));
    defs.append(clip);
    svg.append(defs);
    const ball = svgNode("g", { class: "plinko__ball", id: "plinko-ball" });
    const image = svgNode("image", {
        x: -ballR,
        y: -ballR,
        width: ballR * 2,
        height: ballR * 2,
        preserveAspectRatio: "xMidYMid slice",
        "clip-path": `url(#${clipId})`,
    });
    image.setAttribute("href", "./plinko-ball.webp");
    image.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", "./plinko-ball.webp");
    ball.append(image);
    ball.append(svgNode("circle", {
        cx: 0,
        cy: 0,
        r: ballR,
        fill: "none",
        stroke: "rgba(255,255,255,0.85)",
        "stroke-width": Math.max(0.7, ballR * 0.08),
    }));
    ball.style.transform = `translate(${PLINKO_W / 2}px, ${top / 2}px)`;
    svg.append(ball);
    return { node: svg, height, width: PLINKO_W, top, gap };
}
export function plinkoScreen(snapshot, ui, actions) {
    const options = snapshot.plinko?.options ?? [8, 10, 12];
    const table = snapshot.plinko?.tables[String(ui.plinkoRows)];
    const rows = table?.rows ?? ui.plinkoRows;
    const mults = table?.multipliers ?? [];
    const slots = Math.max(mults.length, 1);
    const last = snapshot.lastPlinko;
    // кегль подписи подбираем под ширину лунки, чтобы «24.4» не наезжало
    const step = PLINKO_W / slots;
    const fontSize = Math.min(11, Math.max(7.5, (step - 6) * 0.42));
    const board = plinkoBoard(rows, mults, last?.slot ?? null, fontSize);
    const boardWrap = el("section", {
        class: "plinko__board",
        "data-w": String(board.width),
        "data-rows": String(rows),
        "data-slots": String(slots),
        "data-top": String(board.top),
        "data-gap": String(board.gap),
        "data-slot-h": String(PLINKO_SLOT_H),
    });
    boardWrap.append(board.node);
    const amountChips = [1n, 5n, 10n, 25n];
    return el("div", { class: "screen screen--plinko" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Плинко")), 
    // выбор рядов — сверху, чтобы не листать к кнопке
    el("div", { class: "plinko__rows" }, ...options.map((value) => el("button", {
        class: `plinko__row-btn${ui.plinkoRows === value ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            actions.setPlinkoRows(value);
        },
    }, `${value}`)), el("span", { class: "plinko__rtp" }, `RTP ${((table?.rtp ?? 0.95) * 100).toFixed(1)}%`)), boardWrap, el("div", { class: "field-label" }, "Ставка"), betControl(ui.plinkoAmount, amountChips.map((amount) => amount * GRAM), actions.setPlinkoAmount), el("button", {
        class: "btn btn--primary",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.playPlinko();
        },
    }, snapshot.busy ? "Шарик летит…" : `Бросить · ${fmt(ui.plinkoAmount)} ⭐`), el("p", { class: "footnote" }, "Шарик на каждом ряду уходит влево или вправо с равным шансом. Лунка определяет выплату, крайние — самые дорогие."));
}
export function coinScreen(snapshot, ui, actions) {
    const last = snapshot.lastCoin;
    const sideName = (side) => (side === "heads" ? "Орёл" : "Решка");
    const hasLottie = Boolean(window.lottie);
    const coin = hasLottie
        ? el("div", { class: "coin-lottie", id: "coin-anim" })
        : el("div", {
            class: `coin${last ? (last.side === "heads" ? " is-heads" : " is-tails") : ""}`,
            id: "coin",
        }, el("div", { class: "coin__face coin__face--heads" }, "О"), el("div", { class: "coin__face coin__face--tails" }, "Р"));
    const sides = [
        { id: "heads", label: "Орёл" },
        { id: "tails", label: "Решка" },
    ];
    const hint = last
        ? last.win
            ? `Выпал ${sideName(last.side)} — вы угадали`
            : `Выпал ${sideName(last.side)} — не угадали`
        : "Выберите сторону и подбросьте";
    return el("div", { class: "screen screen--coin" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Монетка")), el("div", { class: "coin-wrap" }, coin), el("div", { class: "coin__hint", id: "coin-hint" }, hint), el("div", { class: "chips" }, ...sides.map((side) => el("button", {
        class: `chip${ui.coinSide === side.id ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            actions.setCoinSide(side.id);
        },
    }, side.label))), el("div", { class: "field-label" }, "Ставка"), betControl(ui.coinAmount, [1n * GRAM, 5n * GRAM, 10n * GRAM, 25n * GRAM], actions.setCoinAmount), el("button", {
        class: "btn btn--primary",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.flipCoin();
        },
    }, snapshot.busy ? "Монетка крутится…" : `Подбросить · ${fmt(ui.coinAmount)} ⭐`), el("p", { class: "footnote" }, "Шанс угадать сторону — 50%. Угадали — выплата ×1.9, не угадали — ставка сгорает."));
}
export function renderScreen(snapshot, ui, actions) {
    switch (ui.tab) {
        case "dice":
            return diceScreen(snapshot, ui, actions);
        case "boxes":
            return boxesScreen(snapshot, actions);
        case "cases":
            return casesScreen(snapshot, actions);
        case "upgrade":
            return upgradeScreen(snapshot, ui, actions);
        case "profile":
            return profileScreen(snapshot, actions);
        case "pot":
            return potScreen(snapshot, actions);
        case "games":
            return gamesScreen(snapshot, actions);
        case "plinko":
            return plinkoScreen(snapshot, ui, actions);
        case "coin":
            return coinScreen(snapshot, ui, actions);
        default:
            return homeScreen(snapshot, actions);
    }
}
