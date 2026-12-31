/**
 * Экраны мини-аппа. Чистые функции: состояние -> DOM.
 * Никаких фреймворков — только el() и данные из стора.
 */
import { el, snowCap } from "./dom.js";
import { fmt, } from "./store.js";
import { haptic, openTelegramLink, telegramUser } from "./telegram.js";
import { openCaseDetail } from "./caseDetail.js";
export function potClock(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(total / 60);
    const rest = total % 60;
    return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
const GRAM = 1000000000n;
export const DICE_MIN_BET = 25n * GRAM;
const ICONS = {
    home: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/></svg>`,
    dice: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="15.5" cy="8.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="8.5" cy="15.5" r="1.4" fill="currentColor" stroke="none"/></svg>`,
    upgrade: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>`,
    profile: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>`,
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
function tile(opts) {
    return el("button", {
        class: `tile${opts.soon ? " is-soon" : ""}${opts.image ? " tile--art" : ""}${opts.snow !== undefined ? ` tile--snow-${opts.snow}` : ""}${opts.className ? " " + opts.className : ""}`,
        onClick: opts.soon ? () => haptic("error") : opts.onClick,
    }, opts.snow !== undefined ? snowCap(opts.snow) : "", opts.image ? el("img", { class: "tile__art", src: opts.image, alt: "" }) : el("div", { class: "tile__icon" }, icon(opts.iconName)), el("div", { class: "tile__body" }, el("div", { class: "tile__title" }, opts.title), el("div", { class: "tile__sub" }, opts.soon ? "скоро" : opts.subtitle)));
}
export function homeScreen(snapshot, actions) {
    const tgUser = telegramUser();
    const nickname = tgUser.username ? `@${tgUser.username}` : tgUser.first_name || "Игрок";
    const initials = (tgUser.first_name || nickname).trim().slice(0, 2).toUpperCase();
    let heroTapTimer = null;
    let heroTapCount = 0;
    return el("div", { class: "screen" }, el("header", { class: "topbar" }, el("div", { class: "topbar__brand" }, tgUser.photo_url
        ? el("span", { class: "topbar__avatar" }, el("img", { src: tgUser.photo_url, alt: "" }))
        : el("span", { class: "topbar__avatar topbar__avatar--fallback" }, initials), el("span", { class: "topbar__name" }, nickname)), el("button", {
        class: "topbar__balance",
        type: "button",
        "aria-label": "Пополнить баланс",
        onClick: () => {
            haptic("light");
            actions.openDeposit();
        },
    }, el("span", { class: "topbar__sum" }, fmt(snapshot.balance)), el("span", { class: "topbar__unit" }, "⭐"))), el("section", { class: "hero" }, snowCap(0), el("div", {
        class: "hero__art",
        onClick: (event) => {
            haptic("medium");
            const node = event.currentTarget;
            node.classList.remove("is-tapped");
            // перезапуск анимации на повторный тап
            void node.offsetWidth;
            node.classList.add("is-tapped");
            if (heroTapTimer !== null)
                window.clearTimeout(heroTapTimer);
            heroTapTimer = window.setTimeout(() => {
                node.classList.remove("is-tapped");
                heroTapTimer = null;
            }, 800);
            heroTapCount += 1;
            if (heroTapCount === 100) {
                actions.claimRabbitTapBonus();
                heroTapCount = 0;
            }
        },
    }, el("img", { class: "hero__img hero__img--main", src: "./rabbit-hero.webp", alt: "" }), el("img", { class: "hero__img hero__img--alt", src: "./rabbit-hero-alt.webp", alt: "" })), el("div", { class: "hero__body" }, el("h1", { class: "hero__title" }, "Крути.", el("br"), "Забирай."), el("button", {
        class: "btn btn--primary hero__cta",
        onClick: () => {
            haptic("light");
            actions.navigate("games");
        },
    }, "Играть"), el("p", { class: "hero__sub" }, "Тапай по зайцу и получи подарок"))), el("div", { class: "tiles tiles--arcade" }, tile({
        title: "Бесплатный подарок",
        subtitle: "раз в 24 часа",
        iconName: "star",
        image: "./tiles/gift.webp",
        className: "tile--wide",
        snow: 1,
        onClick: () => actions.navigate("gift"),
    }), tile({
        title: "Плинко",
        subtitle: "8–12 рядов",
        iconName: "dice",
        image: "./tiles/plinko.webp",
        snow: 2,
        onClick: () => actions.navigate("plinko"),
    }), tile({
        title: "Монетка",
        subtitle: "заяц или решка",
        iconName: "dice",
        image: "./tiles/coin.webp",
        snow: 3,
        onClick: () => actions.navigate("coin"),
    }), tile({
        title: "Dice",
        subtitle: "честный бросок",
        iconName: "dice",
        image: "./tiles/dice.webp",
        snow: 4,
        onClick: () => actions.navigate("dice"),
    }), tile({
        title: "Котёл",
        subtitle: "общий банк",
        iconName: "swords",
        image: "./tiles/pot.webp",
        snow: 0,
        onClick: () => actions.navigate("pot"),
    }), tile({
        title: "Кейсы",
        subtitle: "Звёздные ящики · от 50 ⭐",
        iconName: "star",
        image: "./tiles/cases.webp",
        className: "tile--wide",
        snow: 1,
        onClick: () => actions.navigate("cases"),
    })));
}
export function gamesScreen(snapshot, actions) {
    const items = [
        { title: "Dice", subtitle: "честный бросок", iconName: "dice", image: "./tiles/dice.webp", tab: "dice" },
        { title: "Плинко", subtitle: "шарик и лунки", iconName: "dice", image: "./tiles/plinko.webp", tab: "plinko" },
        { title: "Монетка", subtitle: "заяц или решка", iconName: "dice", image: "./tiles/coin.webp", tab: "coin" },
        { title: "Котёл", subtitle: "общий банк", iconName: "swords", image: "./tiles/pot.webp", tab: "pot" },
        { title: "Бесплатный подарок", subtitle: "раз в 24 часа", iconName: "star", image: "./tiles/gift.webp", tab: "gift", className: "tile--wide" },
    ];
    return el("div", { class: "screen" }, tabHeader("Игры", snapshot, actions), el("div", { class: "tiles tiles--arcade" }, ...items.map((item) => tile({
        title: item.title,
        subtitle: item.subtitle,
        iconName: item.iconName,
        image: item.image,
        className: item.className,
        onClick: () => actions.navigate(item.tab),
    }))));
}
function cubeFace(cls, dots, red = false) {
    return el("div", { class: `cube__face ${cls}` }, ...dots.map(([row, col]) => el("span", {
        class: `cube__dot${red ? " cube__dot--red" : ""}`,
        style: { gridRow: String(row), gridColumn: String(col) },
    })));
}
/** Поле своей ставки + быстрые суммы одним блоком. */
function betControl(value, presets, onChange, min = 0n) {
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
            const amount = BigInt(Math.round(parsed * 1e9));
            const next = amount < min ? min : amount;
            target.value = fmt(next);
            onChange(next);
        },
    });
    return el("div", { class: "bet" }, el("label", { class: "bet__field" }, input, el("span", { class: "bet__unit" }, "⭐")), el("div", { class: "chips chips--tight" }, ...presets.map((preset) => el("button", {
        class: `chip${preset === value ? " is-active" : ""}`,
        onClick: () => {
            haptic("light");
            onChange(preset);
        },
    }, fmt(preset)))), min > 0n ? el("div", { class: "bet__min" }, `Минимум ${fmt(min)} ⭐`) : null);
}
const DICE_CHANCES = [0.5, 0.25, 0.1];
function chanceSelect(value, disabled, onChange) {
    const select = el("select", {
        class: "chance-field__control",
        "aria-label": "Шанс",
        disabled: disabled || undefined,
        onChange: (event) => {
            haptic("light");
            onChange(Number(event.target.value));
        },
    }, ...DICE_CHANCES.map((option) => el("option", { value: String(option) }, `${(option * 100).toFixed(0)}% · ×${(1 / option * 0.985).toFixed(2).replace(".", ",")}`)));
    select.value = String(value);
    return el("div", { class: "chance-field" }, select);
}
export function diceScreen(snapshot, ui, actions) {
    const last = snapshot.lastDice;
    const chance = ui.rolling ? ui.diceChance : last?.chance ?? ui.diceChance;
    const chancePercent = Math.min(100, Math.max(0, chance * 100));
    const multiplier = 1 / chance * 0.985;
    const rollPercent = !ui.rolling && last ? Math.min(100, Math.max(0, last.roll * 100)) : 0;
    const valueText = ui.rolling || !last ? "—" : (last.roll * 100).toFixed(2).replace(".", ",");
    const labelText = ui.rolling
        ? "Заяц прыгает…"
        : last
            ? last.win
                ? `бросок · победа +${fmt(last.payoutNano - last.amountNano)} ⭐`
                : `бросок · мимо −${fmt(last.amountNano)} ⭐`
            : "ожидание броска";
    const amounts = [25n, 50n, 100n, 250n];
    const stage = el("section", {
        id: "dice-stage",
        class: `stage${ui.rolling ? " stage--rolling" : ""}${!ui.rolling && last ? (last.win ? " is-win" : " is-lose") : ""}`,
    }, el("div", { class: "stage__value", id: "dice-value" }, valueText), el("div", { class: `stage__label${ui.rolling ? " stage__label--running" : ""}`, id: "dice-label" }, labelText), el("div", { class: "dice-scale" }, el("div", { class: "dice-scale__track" }, el("div", { class: "dice-scale__zone", style: { width: `${chancePercent}%` } }), el("div", { class: "dice-scale__mark", style: { left: `${chancePercent}%` } }), el("div", { class: "dice-scale__rabbit", id: "dice-rabbit", style: { left: `${rollPercent}%` } }, el("img", { src: "./rabbit-hero.webp", alt: "" }))), el("div", { class: "dice-scale__ends" }, el("span", {}, "0"), el("span", {}, "100"))), el("div", { class: "stage__threshold", id: "dice-threshold" }, `нужно меньше ${chancePercent.toFixed(0)} · выплата ×${multiplier.toFixed(2).replace(".", ",")}`));
    return el("div", { class: "screen" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Dice"), el("span", { class: "screen__hint" }, "шанс и выплата")), stage, el("div", { class: "field-label" }, "Шанс"), chanceSelect(ui.diceChance, ui.rolling, actions.setChance), el("div", { class: "field-label" }, "Ставка"), betControl(ui.diceAmount, amounts.map((amount) => amount * GRAM), actions.setAmount, DICE_MIN_BET), el("button", {
        class: "btn btn--primary",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.rollDice();
        },
    }, snapshot.busy ? "Считаем…" : `Бросить · ${fmt(ui.diceAmount)} ⭐`), snapshot.history.length > 0
        ? el("div", { class: "history" }, ...snapshot.history.map((h) => el("span", { class: `history__dot${h.win ? " is-win" : " is-lose"}` }, (h.roll * 100).toFixed(1).replace(".", ","))))
        : el("div", { class: "history__empty" }, "История появится после первого броска"));
}
function targetChance(stakeNano, targetNano) {
    const raw = (Number(stakeNano) / Number(targetNano)) * 0.94;
    return Math.min(0.95, Math.max(0.01, raw));
}
function clock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":");
}
export function giftScreen(snapshot, actions) {
    const gift = snapshot.gift;
    const min = gift?.min ?? 10;
    const max = gift?.max ?? 50;
    const bonus = gift?.bonus ?? 0;
    const nextAt = gift?.nextAt ?? null;
    const remaining = nextAt ? Math.max(0, nextAt - Date.now()) : 0;
    const available = remaining <= 0;
    const friendGift = snapshot.friendGift;
    const friendRequired = friendGift?.required ?? 2;
    const friendRemaining = friendGift?.remaining ?? friendRequired;
    const friendAvailable = friendGift?.canClaim ?? false;
    const friendClaimed = friendGift?.claimed ?? false;
    const botUsername = "rabbitgift_bot";
    const friendInviteUrl = `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${botUsername}?start=${telegramUser().id}`)}&text=${encodeURIComponent("Заходи в игру — получи 50 ⭐ бесплатно")}`;
    return el("div", { class: "screen" }, el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Бесплатные подарки"), el("span", { class: "screen__hint" }, "2 подарка")), el("section", { class: "gift-card" }, snowCap(2), el("div", { class: "gift-card__glow" }), el("div", { class: "gift-card__media", id: "gift-anim" }, el("img", { class: "gift-card__img", src: "./tiles/gift.webp", alt: "" })), el("div", { class: "gift-card__title" }, available ? "Подарок просто так" : "Подарок получен"), el("div", { class: "gift-card__text" }, available
        ? `Заберите подарок от ${min} до ${max} ⭐. Следующий — через 24 часа.`
        : "Следующий подарок будет доступен через"), available
        ? null
        : el("div", {
            class: "gift-card__timer",
            "data-gift-timer": "1",
            "data-next-at": String(nextAt ?? 0),
        }, clock(remaining)), available
        ? el("button", {
            class: "btn btn--primary",
            disabled: snapshot.busy || undefined,
            onClick: () => {
                haptic("medium");
                actions.claimGift();
            },
        }, snapshot.busy ? "Открываем…" : "Забрать подарок")
        : null), el("section", { class: "gift-card gift-card--friends" }, snowCap(4), el("div", { class: "gift-card__glow" }), el("div", { class: "gift-card__title" }, friendClaimed ? "Подарок за друзей получен" : "За двух друзей"), el("div", { class: "gift-card__text" }, friendClaimed
        ? `Бонус ${friendGift?.min ?? 150} ⭐ начислен один раз. Повторно его получить нельзя.`
        : friendAvailable
            ? `Оба друга вошли в бота. Подарок ${friendGift?.min ?? 150} ⭐ уже ждёт.`
            : `Пригласите ${friendRequired} друзей — после этого подарим ${friendGift?.min ?? 150} ⭐ один раз.`), friendClaimed
        ? null
        : el("div", { class: "gift-card__friends-row" }, el("span", { class: "gift-card__friends-count" }, `${Math.max(0, friendRequired - friendRemaining)} / ${friendRequired} друзей`), el("span", { class: "gift-card__friends-hint" }, friendRemaining > 0 ? `осталось ${friendRemaining}` : "готово")), friendClaimed
        ? null
        : el("div", { class: "gift-card__progress", "aria-hidden": "true" }, el("span", {
            class: "gift-card__progress-fill",
            style: { width: `${Math.min(100, Math.max(0, ((friendRequired - friendRemaining) / friendRequired) * 100))}%` },
        })), friendClaimed
        ? null
        : friendAvailable
            ? el("button", {
                class: "btn btn--primary",
                disabled: snapshot.busy || undefined,
                onClick: () => {
                    haptic("medium");
                    actions.claimFriendGift();
                },
            }, snapshot.busy ? "Открываем…" : "Забрать подарок")
            : el("div", { class: "gift-card__actions" }, el("button", {
                class: "btn btn--primary",
                type: "button",
                onClick: () => {
                    haptic("light");
                    openTelegramLink(friendInviteUrl);
                },
            }, "Пригласить друзей"), el("button", {
                class: "btn btn--ghost",
                type: "button",
                disabled: snapshot.busy || undefined,
                onClick: () => {
                    haptic("light");
                    actions.claimFriendGift();
                },
            }, "Проверить подарок"))), el("p", { class: "footnote" }, friendClaimed
        ? "Награда за друзей уже получена — она начисляется один раз."
        : `Награда за друзей: ${friendGift?.min ?? 150} ⭐ один раз за двух друзей.`));
}
const NFT_RARITY_LABELS = {
    uncommon: "Необычная",
    rare: "Редкая",
    epic: "Эпическая",
    legendary: "Легендарная",
};
function formatNftGram(value) {
    if (!Number.isFinite(value) || value <= 0)
        return "0";
    return value.toLocaleString("ru-RU", {
        maximumFractionDigits: value >= 1 ? 3 : 6,
    });
}
function nftGiftCard(gift, actions, price) {
    const initial = (gift.model || gift.baseName || "★").trim().charAt(0).toUpperCase() || "★";
    const rarity = gift.modelRarity ? NFT_RARITY_LABELS[gift.modelRarity] ?? gift.modelRarity : "";
    const tags = [rarity, gift.isBlockchain ? "TON" : ""].filter(Boolean);
    const openLabel = `Открыть ${gift.title} в Telegram`;
    return el("div", { class: "nft-gift" }, el("a", {
        class: "nft-gift__art-link",
        href: gift.url,
        target: "_blank",
        rel: "noreferrer",
        "aria-label": openLabel,
        onClick: () => haptic("light"),
    }, el("span", {
        class: "nft-gift__art",
        style: {
            background: `linear-gradient(135deg, ${gift.colors.center} 0%, ${gift.colors.edge} 100%)`,
            color: gift.colors.symbol,
        },
    }, gift.art
        ? el("img", { class: "nft-gift__img", src: gift.art, alt: "" })
        : el("span", { class: "nft-gift__art-initial" }, initial), gift.number > 0
        ? el("span", { class: "nft-gift__art-number", style: { color: gift.colors.text } }, `#${gift.number}`)
        : null)), el("div", { class: "nft-gift__body" }, el("a", {
        class: "nft-gift__name",
        href: gift.url,
        target: "_blank",
        rel: "noreferrer",
        onClick: () => haptic("light"),
    }, gift.title), el("span", { class: "nft-gift__meta" }, [gift.model, gift.backdrop].filter(Boolean).join(" · ")), tags.length > 0
        ? el("span", { class: "nft-gift__tags" }, ...tags.map((tag) => el("span", { class: "nft-gift__tag" }, tag)))
        : null, price
        ? el("div", {
            class: "nft-gift__price",
            title: "Цена выкупа: −25% от минимальной цены (флора)",
        }, el("span", { class: "nft-gift__price-label" }, "Выкуп"), el("strong", { class: "nft-gift__price-stars" }, `${price.stars.toLocaleString("ru-RU")} ⭐`), el("span", { class: "nft-gift__price-gram" }, `≈ ${formatNftGram(price.ton)} GRAM`))
        : null, el("div", { class: "nft-gift__actions" }, el("a", {
        class: "nft-gift__open",
        href: gift.url,
        target: "_blank",
        rel: "noreferrer",
        onClick: () => haptic("light"),
    }, "Открыть в Telegram"), el("button", {
        class: "nft-gift__sell",
        type: "button",
        disabled: gift.isBlockchain || undefined,
        title: gift.isBlockchain ? "TON-подарки нельзя передать внутри Telegram" : undefined,
        onClick: (event) => {
            event.stopPropagation();
            haptic("light");
            actions.openNftSell(gift.name);
        },
    }, "Продать")), gift.isBlockchain
        ? el("span", { class: "nft-gift__sell-note" }, "TON-подарок: передача только on-chain")
        : null));
}
export function profileScreen(snapshot, actions) {
    const tgUser = telegramUser();
    const username = tgUser.username ? `@${tgUser.username}` : "";
    const status = snapshot.status;
    const nftGifts = snapshot.nftGifts;
    const nftCount = nftGifts.length > 0
        ? `${nftGifts.length}${snapshot.nftGiftsIncomplete ? "+" : ""}`
        : snapshot.nftGiftsStatus === "loading" || snapshot.nftGiftsStatus === "idle"
            ? "…"
            : snapshot.nftGiftsStatus === "error"
                ? "—"
                : "0";
    const statusBlock = status
        ? el("div", { class: "profile-status-block" }, el("div", { class: "profile-status" }, el("span", { class: "profile-status__seal", "aria-hidden": "true" }, String(status.level)), el("div", { class: "profile-status__body" }, el("span", { class: "profile-status__label" }, "Статус"), el("strong", { class: "profile-status__title" }, status.title))), el("div", { class: "profile-status__progress" }, el("div", {
            class: "profile-status__track",
            role: "progressbar",
            "aria-valuemin": "0",
            "aria-valuemax": "100",
            "aria-valuenow": String(Math.round(status.progress)),
        }, el("span", { class: "profile-status__fill", style: { width: `${status.progress}%` } })), el("div", { class: "profile-status__hint" }, status.next
            ? `Потрачено ${fmt(status.spentNano)} ⭐ · до «${status.next.genitive}» — ${fmt(status.next.remainingNano)} ⭐`
            : `Потрачено ${fmt(status.spentNano)} ⭐ · максимальный статус`)), status.dailyBonusStars > 0
            ? el("div", { class: "profile-status__bonus" }, `Бонус к дневному подарку: +${status.dailyBonusStars} ⭐`)
            : null)
        : null;
    let collectionContent;
    if (nftGifts.length > 0) {
        collectionContent = el("div", { class: "nft-gifts" }, ...nftGifts.map((gift) => nftGiftCard(gift, actions, gift.isBlockchain ? undefined : snapshot.nftGiftPrices[gift.name])));
    }
    else if (snapshot.nftGiftsStatus === "error") {
        collectionContent = el("div", { class: "profile-empty" }, el("img", { class: "profile-empty__art", src: "./gift-400.webp", alt: "" }), el("div", { class: "profile-empty__text" }, "Не удалось загрузить NFT-подарки из Telegram."), el("button", {
            class: "profile-nft-retry",
            type: "button",
            onClick: () => {
                haptic("light");
                actions.reloadNftGifts();
            },
        }, "Повторить"));
    }
    else if (snapshot.nftGiftsStatus === "ready") {
        collectionContent = el("div", { class: "profile-empty" }, el("img", { class: "profile-empty__art", src: "./gift-400.webp", alt: "" }), el("div", { class: "profile-empty__text" }, "В Telegram пока нет NFT-подарков."));
    }
    else {
        collectionContent = el("div", { class: "profile-empty" }, el("img", { class: "profile-empty__art", src: "./gift-400.webp", alt: "" }), el("div", { class: "profile-empty__text" }, "Загружаем NFT-подарки из Telegram…"));
    }
    const floorSource = nftGifts.some((gift) => !gift.isBlockchain) &&
        Object.keys(snapshot.nftGiftPrices).length > 0
        ? el("div", { class: "profile-data-source" }, "Флор выкупа: ", el("a", {
            href: "https://tggifts.com",
            target: "_blank",
            rel: "noreferrer",
            onClick: () => haptic("light"),
        }, "Data: TG Gifts (tggifts.com)"))
        : null;
    return el("div", { class: "screen" }, tabHeader("Профиль", snapshot, actions), el("section", { class: `profile-pass${status ? ` profile-pass--${status.key}` : ""}` }, el("div", { class: "profile-pass__top" }, el("span", {
        class: `profile-pass__avatar ${tgUser.photo_url ? "profile-pass__avatar--photo" : "profile-pass__avatar--rabbit"}`,
    }, el("img", { src: tgUser.photo_url || "./rabbit.png", alt: "" })), el("div", { class: "profile-pass__identity" }, el("div", { class: "profile-pass__caption" }, "Игрок Rabbit Gifts"), el("h3", { class: "profile-pass__name" }, snapshot.name), username ? el("div", { class: "profile-pass__username" }, username) : null)), statusBlock, el("div", { class: "profile-pass__stats" }, el("div", { class: "profile-stat" }, el("span", { class: "profile-stat__label" }, "Раундов"), el("strong", { class: "profile-stat__value" }, String(snapshot.nonce))), el("div", { class: "profile-stat" }, el("span", { class: "profile-stat__label" }, "NFT-подарков"), el("strong", { class: "profile-stat__value" }, nftCount)), el("div", { class: "profile-stat" }, el("span", { class: "profile-stat__label" }, "В игре"), el("strong", { class: "profile-stat__value" }, fmt(snapshot.locked))))), el("section", { class: "profile-withdraw" }, el("div", { class: "profile-withdraw__copy" }, el("h3", { class: "profile-withdraw__title" }, "Вывод средств"), el("p", { class: "profile-withdraw__hint" }, "Минимум 2 000 ⭐ · раз в 24 часа · TON")), el("button", {
        class: "btn btn--primary profile-withdraw__btn",
        type: "button",
        onClick: () => {
            haptic("light");
            actions.openWithdraw();
        },
    }, "Вывести")), el("section", { class: "profile-withdraw profile-support" }, el("div", { class: "profile-withdraw__copy" }, el("h3", { class: "profile-withdraw__title" }, "Поддержка"), el("p", { class: "profile-withdraw__hint" }, "Напиши боту — он передаст обращение администратору.")), el("button", {
        class: "btn btn--ghost profile-withdraw__btn",
        type: "button",
        onClick: () => {
            haptic("light");
            openTelegramLink("https://t.me/rabbitgift_bot?start=support");
        },
    }, "Написать")), el("div", { class: "profile-collection-head" }, el("h3", { class: "profile-collection-title" }, "Мои NFT-подарки"), el("span", { class: "profile-collection-meta" }, nftGifts.length > 0
        ? `${nftGifts.length} шт.${snapshot.nftGiftsIncomplete ? "+" : ""}`
        : snapshot.nftGiftsStatus === "ready"
            ? "0 шт."
            : snapshot.nftGiftsStatus === "error"
                ? "—"
                : "…")), collectionContent, floorSource, el("section", { class: "profile-proof" }, el("h3", { class: "profile-proof__title" }, "Честность"), el("div", { class: "profile-proof__text" }, "Хеш сида, опубликованный до начала игры"), el("code", { class: "profile-proof__hash" }, snapshot.commitment)), el("button", {
        class: "profile-reset",
        type: "button",
        onClick: () => {
            haptic("light");
            actions.reset();
        },
    }, "Сбросить историю"));
}
function headerBalance(snapshot, actions) {
    const amount = fmt(snapshot.balance);
    const density = amount.length >= 8 ? " cases-balance--dense" : amount.length >= 6 ? " cases-balance--tight" : "";
    return el("div", { class: `cases-balance${density}` }, el("span", { class: "cases-balance__star", "aria-hidden": "true" }), el("span", { class: "cases-balance__amount" }, amount), el("button", {
        class: "cases-balance__topup",
        type: "button",
        "aria-label": "Пополнить баланс",
        onClick: () => {
            haptic("light");
            actions.openDeposit();
        },
    }, el("span", { class: "cases-balance__plus", "aria-hidden": "true" }, "+")));
}
/** Шапка раздела: крупный заголовок слева, компактный баланс справа. */
function tabHeader(title, snapshot, actions) {
    return el("header", { class: "cases-head" }, el("div", { class: "cases-head__titles" }, el("h2", { class: "cases-head__title" }, title)), headerBalance(snapshot, actions));
}
const CASE_COVERS = {
    "spark-25": "./cases/spark-25.webp",
    "star-50": "./cases/star-50.webp",
    "comet-100": "./cases/comet-100.webp",
    "nebula-250": "./cases/nebula-250.webp",
    "galaxy-500": "./cases/galaxy-500.webp",
    "supernova-750": "./cases/supernova-750.webp",
    "legend-1000": "./cases/legend-1000.webp",
};
export function casesScreen(snapshot, actions) {
    const header = tabHeader("Кейсы", snapshot, actions);
    const grid = snapshot.cases.length === 0
        ? el("div", { class: "empty" }, "Кейсов пока нет.")
        : el("div", { class: "case-grid" }, ...snapshot.cases.map((item, index) => {
            const cover = CASE_COVERS[item.id];
            const fallbackArt = index % 3 === 0
                ? "./rabbit-hero.webp"
                : index % 3 === 1
                    ? "./rabbit-hero-alt.webp"
                    : "./rabbit.png";
            const media = cover
                ? [
                    el("img", {
                        class: "case-tile__cover",
                        src: cover,
                        alt: "",
                        loading: "lazy",
                        decoding: "async",
                    }),
                ]
                : [
                    el("span", { class: "case-tile__bg", "aria-hidden": "true" }),
                    el("img", { class: "case-tile__art", src: fallbackArt, alt: "" }),
                ];
            return el("button", {
                class: `case-tile case-tile--${index % 7}${cover ? " case-tile--cover" : ""}`,
                type: "button",
                "aria-label": `Кейс ${item.name}, цена ${fmt(item.priceNano)} звёзд`,
                onClick: () => {
                    haptic("medium");
                    openCaseDetail(item, snapshot.balance, actions);
                },
            }, snowCap(index), ...media, el("span", { class: "case-tile__price" }, el("span", { class: "case-tile__price-star", "aria-hidden": "true" }, "★"), fmt(item.priceNano)), el("span", { class: "case-tile__name" }, item.name.toUpperCase()));
        }));
    return el("div", { class: "screen cases-screen" }, header, grid);
}
export function potScreen(snapshot, actions) {
    const pot = snapshot.pot;
    const header = el("header", { class: "screen__head" }, el("h2", { class: "screen__title" }, "Котёл"), el("span", { class: "screen__hint" }, pot ? (pot.players < pot.minPlayers ? "ждём игроков" : "раунд идёт") : "загрузка"));
    if (!pot) {
        return el("div", { class: "screen" }, header, el("div", { class: "empty" }, "Загружаем котёл…"));
    }
    const tickets = [1, 3, 5, 10];
    const participants = pot.participants.length === 0
        ? el("div", { class: "empty" }, "Пока никого")
        : el("div", { class: "pot__people" }, ...pot.participants.map((person) => el("div", { class: `pot__person${person.name === snapshot.name ? " is-me" : ""}` }, el("span", {
            class: "pot__person-dot",
            style: { background: person.color },
            "aria-hidden": "true",
        }), el("span", { class: "pot__person-name" }, person.name), el("span", { class: "pot__person-count" }, `${person.count} бил.`), el("span", { class: "pot__person-share" }, `${(person.share * 100).toFixed(0)}%`))));
    const history = pot.history.length === 0
        ? null
        : el("section", { class: "note" }, el("div", { class: "note__title" }, "Последние розыгрыши"), ...pot.history.map((win) => el("div", { class: "pot__history-row" }, el("span", {}, win.winnerName), el("span", { class: "pot__history-sum" }, `${fmt(BigInt(win.payoutNano))} ⭐`))));
    return el("div", { class: "screen" }, header, el("section", { class: `pot${pot.secondsLeft <= 10 ? " is-ending" : ""}` }, el("div", { class: "pot__label" }, "Общий банк"), el("div", { class: "pot__sum" }, `${fmt(pot.totalNano)} ⭐`), el("div", { class: "pot__meta" }, `${pot.totalTickets} билетов · участников ${pot.players}/${pot.minPlayers} · комиссия ${(pot.rake * 100).toFixed(0)}%`), el("div", { class: `pot__timer${pot.players < pot.minPlayers ? " is-waiting" : ""}` }, el("span", { class: "pot__timer-label" }, pot.players < pot.minPlayers ? "До конца раунда" : "До розыгрыша"), el("span", { class: "pot__timer-value", "data-pot-ends-at": String(pot.endsAt) }, potClock(pot.secondsLeft))), el("div", { class: "pot__bar" }, ...pot.participants.map((person) => el("div", {
        class: "pot__bar-part",
        style: { width: `${person.share * 100}%`, background: person.color },
        title: person.name,
    }))), el("div", { class: "pot__mine" }, pot.myTickets > 0
        ? `У вас билетов: ${pot.myTickets}${pot.players < pot.minPlayers ? " · ждём игроков" : ""}`
        : "Вы пока не участвуете")), el("div", { class: "field-label" }, `Билет · ${fmt(pot.ticketPriceNano)} ⭐`), el("div", { class: "chips" }, ...tickets.map((count) => el("button", {
        class: "chip",
        disabled: snapshot.busy || undefined,
        onClick: () => {
            haptic("medium");
            actions.buyPot(count);
        },
    }, `${count} бил.`))), el("div", { class: "field-label" }, "Участники"), participants, history, el("p", { class: "footnote" }, "Минимум 3 участника с учётом дома. Дом всегда участвует одним служебным билетом. Если к концу раунда участников меньше 3, билеты игроков вернутся на баланс. Победитель забирает банк минус 7%."));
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
        fill: "#FFC93C",
    }));
    // колы: первый ряд — 3 пина, дальше на один больше (как в игре-референсе)
    for (let row = 0; row < rows; row++) {
        const count = row + 3;
        const y = top + (row + 1) * gap;
        for (let j = 0; j < count; j++) {
            const x = PLINKO_W / 2 + (j - (count - 1) / 2) * step;
            svg.append(svgNode("circle", { cx: x, cy: y, r: pegR, fill: "#FFE9B0", opacity: 0.95 }));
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
    const options = snapshot.plinko?.options ?? [8, 12, 16];
    const table = snapshot.plinko?.tables[String(ui.plinkoRows)];
    const rows = table?.rows ?? ui.plinkoRows;
    const mults = table?.multipliers ?? [];
    const slots = Math.max(mults.length, 1);
    const last = snapshot.lastPlinko;
    // кегль подписи подбираем под ширину лунки, чтобы «24.4» не наезжало
    const step = PLINKO_W / slots;
    const fontSize = Math.min(11, Math.max(9, (step - 6) * 0.42));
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
    }, `${value}`))), boardWrap, el("div", { class: "field-label" }, "Ставка"), betControl(ui.plinkoAmount, amountChips.map((amount) => amount * GRAM), actions.setPlinkoAmount), el("button", {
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
    const sideName = (side) => (side === "heads" ? "Заяц" : "Решка");
    const hasLottie = Boolean(window.lottie);
    const coin = hasLottie
        ? el("div", { class: "coin-lottie", id: "coin-anim" })
        : el("div", {
            class: `coin${last ? (last.side === "heads" ? " is-heads" : " is-tails") : ""}`,
            id: "coin",
        }, el("div", { class: "coin__face coin__face--heads" }, "О"), el("div", { class: "coin__face coin__face--tails" }, "Р"));
    const sides = [
        { id: "heads", label: "Заяц" },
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
    }, snapshot.busy ? "Монетка крутится…" : `Подбросить · ${fmt(ui.coinAmount)} ⭐`), el("p", { class: "footnote" }, "Шанс угадать сторону — 40%. Угадали — выплата ×1,9; не угадали — ставка сгорает."));
}
export function renderScreen(snapshot, ui, actions) {
    switch (ui.tab) {
        case "dice":
            return diceScreen(snapshot, ui, actions);
        case "cases":
            return casesScreen(snapshot, actions);
        case "gift":
            return giftScreen(snapshot, actions);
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
