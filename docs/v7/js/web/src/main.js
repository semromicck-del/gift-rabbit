import { append, el, mount, qs } from "./dom.js";
import { game, fmt } from "./store.js";
import { openCaseReel } from "./caseReel.js";
import { DICE_MIN_BET, potClock, renderScreen, tabBar, } from "./screens.js";
import { isRealTelegram, haptic, telegram } from "./telegram.js";
import { animateDiceRoll } from "./diceScale.js";
import { openGiftTradeSheet } from "./giftTrade.js";
import { openNftSellSheet } from "./nftSell.js";
import { openDepositSheet } from "./deposit.js";
import { openWithdrawSheet } from "./withdraw.js";
import { openTonDepositSheet } from "./tonDeposit.js";
import { attachLiveWins, startLiveWins } from "./liveWins.js";
import { showWinBanner } from "./winBanner.js";
const GRAM = 1000000000n;
const COIN_CACHE_KEY = new URL(import.meta.url).searchParams.get("b") ?? "";
const ui = {
    tab: "home",
    diceChance: 0.5,
    diceAmount: DICE_MIN_BET,
    rolling: false,
    plinkoRows: 12,
    plinkoAmount: 5n * GRAM,
    coinSide: "heads",
    coinAmount: 5n * GRAM,
};
const store = game();
function reloadProfileGifts(force = false) {
    void store.loadNftGifts(force).then(() => {
        if (store.getSnapshot().nftGiftsStatus === "ready") {
            void store.loadNftGiftPrices(force);
        }
    });
}
const actions = {
    navigate(tab) {
        if (ui.tab === tab)
            return;
        ui.tab = tab;
        if (tab === "profile")
            reloadProfileGifts();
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
        if (ui.diceAmount < DICE_MIN_BET) {
            showToast("Минимальная ставка — 25 ⭐", "lose");
            return;
        }
        ui.rolling = true;
        render();
        const rollPromise = store.rollDice(ui.diceAmount, ui.diceChance);
        const targetPromise = rollPromise.then(() => {
            const last = store.getSnapshot().lastDice;
            if (!last)
                return null;
            return { roll: last.roll, chance: last.chance, win: last.win };
        }, () => null);
        const run = diceAnimToken;
        void (async () => {
            try {
                const target = await animateDiceRoll(targetPromise, () => run !== diceAnimToken);
                if (run === diceAnimToken && target?.win) {
                    const last = store.getSnapshot().lastDice;
                    const amountNano = last ? last.payoutNano - last.amountNano : 0n;
                    if (amountNano > 0n) {
                        haptic("success");
                        showWinBanner({ amountNano, game: "Dice", payoutNano: last?.payoutNano });
                    }
                }
            }
            finally {
                ui.rolling = false;
                render();
            }
        })();
    },
    claimGift() {
        if (giftClaiming)
            return;
        giftClaiming = true;
        render();
        giftShaking = true;
        void (async () => {
            try {
                // Сначала тряска, параллельно начисляем подарок. Экран в это время не перерисовывается.
                const shake = playGiftShake();
                const claimed = store.claimGift();
                const [result] = await Promise.all([claimed, shake]);
                if (result) {
                    showToast(`+${fmt(result.amountNano)} ⭐ · подарок`, "win");
                    haptic("success");
                }
            }
            finally {
                giftShaking = false;
                giftClaiming = false;
                render();
            }
        })();
    },
    buyPot(count) {
        void store.buyPot(count);
    },
    setPlinkoRows(rows) {
        ui.plinkoRows = rows;
        render();
    },
    setPlinkoAmount(amount) {
        ui.plinkoAmount = amount;
        render();
    },
    openCase(caseId) {
        if (caseOpening)
            return;
        const def = store.getSnapshot().cases.find((item) => item.id === caseId);
        if (!def)
            return;
        caseOpening = true;
        caseOverlayOpen = true;
        const reel = openCaseReel(def, () => {
            caseOverlayOpen = false;
            render();
        });
        void (async () => {
            try {
                await store.openCase(caseId);
                const result = store.getSnapshot().lastCase;
                if (result) {
                    await reel.play(result.prizeNano);
                    reel.showPrize(result);
                    const win = result.prizeNano > result.priceNano;
                    if (win) {
                        haptic("success");
                        showWinBanner({
                            amountNano: result.prizeNano - result.priceNano,
                            game: "Кейс",
                            payoutNano: result.prizeNano,
                        });
                    }
                    else {
                        showToast(`Выпало ${fmt(result.prizeNano)} ⭐`, "lose");
                        haptic("error");
                    }
                }
                else {
                    reel.close();
                }
            }
            catch {
                reel.close();
            }
            finally {
                caseOpening = false;
                render();
            }
        })();
    },
    reloadNftGifts() {
        reloadProfileGifts(true);
    },
    openNftSell(giftName) {
        const snapshot = store.getSnapshot();
        const gift = snapshot.nftGifts.find((candidate) => candidate.name === giftName);
        if (!gift) {
            showToast("Подарок уже недоступен", "lose");
            return;
        }
        if (gift.isBlockchain) {
            showToast("TON-подарок нельзя передать внутри Telegram", "lose");
            return;
        }
        openNftSellSheet({
            gift,
            onOpen: () => store.nftSellQuote(gift.name),
            onConfirm: () => store.nftSellConfirm(gift.name),
            onCheck: () => store.nftSellCheck(gift.name),
            onCompleted: (order) => {
                showToast(`+${order.payoutStars.toLocaleString("ru-RU")} ⭐ · продано`, "win");
            },
        });
    },
    openWithdraw() {
        const snapshot = store.getSnapshot();
        openWithdrawSheet({
            balance: snapshot.balance,
            onLoad: () => store.loadWithdrawals(),
            onCreate: (stars, address) => store.createWithdrawal(stars, address),
        });
    },
    openDeposit() {
        const snapshot = store.getSnapshot();
        openDepositSheet({
            balance: snapshot.balance,
            onCreateStars: (stars) => store.createStarsDeposit(stars),
            onStarsStatus: (invoiceId) => store.starsDepositStatus(invoiceId),
            onGift: () => {
                actions.navigate("profile");
                showToast("Выбери NFT-подарок и нажми «Продать»", "even");
            },
            onTon: () => {
                const current = store.getSnapshot();
                openTonDepositSheet({
                    balance: current.balance,
                    loadConfig: () => store.tonDepositConfig(),
                    createDeposit: (stars) => store.createTonDeposit(stars),
                    getStatus: (invoiceId) => store.tonDepositStatus(invoiceId),
                    onCompleted: (stars) => {
                        haptic("success");
                        showToast(`+${stars.toLocaleString("ru-RU")} ⭐ · баланс пополнен`, "win");
                    },
                });
            },
            onCompleted: (stars) => {
                haptic("success");
                showToast(`+${stars.toLocaleString("ru-RU")} ⭐ · баланс пополнен`, "win");
            },
        });
    },
    openGiftTrade(itemId) {
        const snapshot = store.getSnapshot();
        if (snapshot.busy)
            return;
        const item = snapshot.items.find((candidate) => candidate.id === itemId);
        const market = snapshot.giftMarket;
        if (!item || item.state !== "vaulted")
            return;
        if (!market) {
            showToast("Торговля подарками пока недоступна", "lose");
            return;
        }
        const saleNano = (item.priceNano * BigInt(market.sellRateBps)) / 10000n;
        openGiftTradeSheet({
            item,
            stock: market.stock,
            sellRateBps: market.sellRateBps,
            onSell: async () => {
                await store.sellGift(item.id);
                showToast(`+${fmt(saleNano)} ⭐ · продано боту`, "win");
            },
            onExchange: async (targetId) => {
                const target = market.stock.find((candidate) => candidate.id === targetId);
                await store.exchangeGift(item.id, targetId);
                const difference = target ? target.priceNano - item.priceNano : 0n;
                showToast(difference > 0n ? `Обмен · доплата ${fmt(difference)} ⭐` : "Обмен без доплаты", "even");
            },
        });
    },
    setCoinSide(side) {
        ui.coinSide = side;
        render();
    },
    claimFriendGift() {
        void (async () => {
            const result = await store.claimFriendGift();
            if (result) {
                showToast(`+${fmt(result.amountNano)} ⭐ · подарок за друзей`, "win");
                haptic("success");
            }
        })();
    },
    claimRabbitTapBonus() {
        void (async () => {
            const result = await store.claimRabbitTapBonus();
            if (result) {
                playRabbitReward(result.amountNano);
                haptic("success");
            }
        })();
    },
    setCoinAmount(amount) {
        ui.coinAmount = amount;
        render();
    },
    flipCoin() {
        if (coinFlipping)
            return;
        coinFlipping = true;
        void (async () => {
            try {
                await store.playCoin(ui.coinAmount, ui.coinSide);
                const result = store.getSnapshot().lastCoin;
                if (result) {
                    haptic(result.win ? "success" : "error");
                    const host = document.getElementById("coin-anim");
                    const player = window.lottie;
                    if (host && player) {
                        stopCoinAnimation();
                        const animation = player.loadAnimation({
                            container: host,
                            renderer: "svg",
                            loop: false,
                            autoplay: true,
                            path: coinPath(result.side),
                        });
                        coinAnimation = animation;
                        animation.setSpeed(1.5);
                        await new Promise((resolve) => {
                            let done = false;
                            const finish = () => {
                                if (done)
                                    return;
                                done = true;
                                resolve();
                            };
                            animation.addEventListener?.("complete", finish);
                            window.setTimeout(finish, 2600);
                        });
                    }
                    else {
                        const coin = document.getElementById("coin");
                        if (coin) {
                            const deg = 4 * 360 + (result.side === "tails" ? 180 : 0);
                            coin.style.transform = `rotateY(${deg}deg)`;
                            await sleep(1150);
                        }
                    }
                    if (result.win) {
                        showWinBanner({
                            amountNano: result.payoutNano - result.amountNano,
                            game: "Монетка",
                            payoutNano: result.payoutNano,
                        });
                    }
                    else {
                        showToast(`−${fmt(result.amountNano)} ⭐`, "lose");
                    }
                }
            }
            finally {
                coinFlipping = false;
                render();
            }
        })();
    },
    playPlinko() {
        if (plinkoRunning)
            return;
        plinkoRunning = true;
        void (async () => {
            try {
                await store.playPlinko(ui.plinkoAmount, ui.plinkoRows);
                const result = store.getSnapshot().lastPlinko;
                if (result) {
                    await animatePlinko(result.path);
                    await sleep(300);
                    const win = result.payoutNano >= result.amountNano;
                    const delta = win ? result.payoutNano - result.amountNano : result.amountNano - result.payoutNano;
                    if (result.payoutNano === result.amountNano) {
                        showToast(`Выплата равна ставке · ×${result.multiplier}`, "even");
                        haptic("light");
                    }
                    else if (win) {
                        haptic("success");
                        showWinBanner({
                            amountNano: delta,
                            game: "Плинко",
                            payoutNano: result.payoutNano,
                        });
                    }
                    else {
                        showToast(`−${fmt(delta)} ⭐ · ×${result.multiplier}`, "lose");
                        haptic("error");
                    }
                }
            }
            finally {
                plinkoRunning = false;
                render();
            }
        })();
    },
    reset() {
        store.reset();
    },
};
const root = qs("#root");
root.className = "app";
let diceAnimToken = 0;
let loadingAnimation = null;
let rollingMounted = false;
let mountedTab = null;
let loadingUntil = 0;
let plinkoRunning = false;
let coinFlipping = false;
let caseOpening = false;
let caseOverlayOpen = false;
let coinAnimation = null;
let giftAnimation = null;
function stopGiftAnimation() {
    if (giftAnimation) {
        giftAnimation.destroy();
        giftAnimation = null;
    }
}
function mountGiftAnimation() {
    const host = document.getElementById("gift-anim");
    if (!host)
        return;
    stopGiftAnimation();
    const player = window.lottie;
    if (!player)
        return;
    // при отключённой анимации остаётся статичная картинка
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        return;
    host.textContent = "";
    const animation = player.loadAnimation({
        container: host,
        renderer: "svg",
        loop: true,
        autoplay: true,
        path: "./gift-levitate.json",
    });
    giftAnimation = animation;
}
function playGiftShake() {
    return (async () => {
        const host = document.getElementById("gift-anim");
        if (!host)
            return;
        // плавно гасим левитацию
        host.classList.add("is-hiding");
        await sleep(170);
        stopGiftAnimation();
        const player = window.lottie;
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        if (!player || reduce) {
            host.classList.remove("is-hiding");
            await sleep(700);
            return;
        }
        host.textContent = "";
        host.classList.remove("is-hiding");
        const animation = player.loadAnimation({
            container: host,
            renderer: "svg",
            loop: false,
            autoplay: true,
            path: "./gift-shake.json",
        });
        giftAnimation = animation;
        await new Promise((resolve) => {
            let done = false;
            const finish = () => {
                if (done)
                    return;
                done = true;
                resolve();
            };
            animation.addEventListener?.("complete", finish);
            window.setTimeout(finish, 2200);
        });
        // подарок «выпадает» вниз и растворяется — без резкого обрыва
        host.classList.add("is-falling");
        await sleep(390);
    })();
}
function stopCoinAnimation() {
    if (coinAnimation) {
        coinAnimation.destroy();
        coinAnimation = null;
    }
}
function coinPath(side) {
    const file = side === "tails" ? "coin-crown.json" : "coin-rabbit.json";
    return COIN_CACHE_KEY ? `./${file}?b=${encodeURIComponent(COIN_CACHE_KEY)}` : `./${file}`;
}
/** Статичный кадр монетки после броска (или в начале). */
function mountCoinStill() {
    const host = document.getElementById("coin-anim");
    if (!host)
        return;
    const player = window.lottie;
    if (!player)
        return;
    const last = store.getSnapshot().lastCoin;
    const path = coinPath(last?.side ?? "heads");
    stopCoinAnimation();
    const animation = player.loadAnimation({
        container: host,
        renderer: "svg",
        loop: false,
        autoplay: false,
        path,
    });
    coinAnimation = animation;
    animation.addEventListener?.("DOMLoaded", () => {
        const total = animation.totalFrames ?? 0;
        const frame = last ? Math.max(0, total - 1) : 0;
        animation.goToAndStop?.(frame, true);
    });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** Награда за 100 тапов: заяц подпрыгивает, по экрану летят звёзды, сумма всплывает. */
function playRabbitReward(amountNano) {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const reward = document.createElement("div");
    reward.className = "rabbit-reward";
    reward.setAttribute("role", "status");
    reward.setAttribute("aria-live", "polite");
    const burst = document.createElement("div");
    burst.className = "rabbit-reward__burst";
    const starColors = ["#ffc93c", "#fff6e5", "#9cc4ff", "#ff6b4a"];
    if (!reduce) {
        for (let index = 0; index < 18; index += 1) {
            const star = document.createElement("span");
            star.className = "rabbit-reward__star";
            const angle = (Math.PI * 2 * index) / 18 + (index % 3) * 0.22;
            const distance = 90 + (index % 5) * 28;
            star.style.setProperty("--rx", `${Math.cos(angle) * distance}px`);
            star.style.setProperty("--ry", `${Math.sin(angle) * distance}px`);
            star.style.setProperty("--r", `${(index % 2 ? 1 : -1) * (120 + index * 8)}deg`);
            star.style.setProperty("--delay", `${(index % 6) * 24}ms`);
            star.style.setProperty("--star-color", starColors[index % starColors.length]);
            star.textContent = index % 3 === 0 ? "★" : "✦";
            burst.append(star);
        }
    }
    const card = document.createElement("div");
    card.className = "rabbit-reward__card";
    const badge = document.createElement("span");
    badge.className = "rabbit-reward__badge";
    badge.textContent = "★";
    const title = document.createElement("strong");
    title.className = "rabbit-reward__title";
    title.textContent = "100 тапов!";
    const sum = document.createElement("span");
    sum.className = "rabbit-reward__sum";
    append(sum, [`+${fmt(amountNano)} ⭐`]);
    card.append(badge, title, sum);
    const rabbit = document.querySelector(".hero__art");
    if (rabbit && !reduce) {
        rabbit.classList.remove("is-reward");
        void rabbit.offsetWidth;
        rabbit.classList.add("is-reward");
        window.setTimeout(() => rabbit.classList.remove("is-reward"), 1300);
    }
    reward.append(burst, card);
    document.body.append(reward);
    requestAnimationFrame(() => reward.classList.add("is-visible"));
    window.setTimeout(() => {
        reward.classList.remove("is-visible");
        window.setTimeout(() => reward.remove(), 380);
    }, 1900);
}
/** Плашка сверху: чтобы результат был виден без прокрутки к кнопке. */
function showToast(text, kind) {
    for (const old of document.querySelectorAll(".toast-top"))
        old.remove();
    const node = document.createElement("div");
    node.className = `toast-top is-${kind}`;
    append(node, [text]);
    document.body.append(node);
    requestAnimationFrame(() => node.classList.add("is-visible"));
    window.setTimeout(() => {
        node.classList.remove("is-visible");
        window.setTimeout(() => node.remove(), 320);
    }, 2600);
}
async function animatePlinko(path) {
    const ball = document.getElementById("plinko-ball");
    const board = document.querySelector(".plinko__board");
    if (!ball || !board)
        return;
    const width = Number(board.dataset.w ?? 400);
    const top = Number(board.dataset.top ?? 26);
    const gap = Number(board.dataset.gap ?? 26);
    const slotH = Number(board.dataset.slotH ?? 24);
    const rows = path.length;
    const slots = rows + 1;
    const step = width / slots;
    // точки пути: старт → каждый ряд → лунка
    const points = [{ x: width / 2, y: top / 2 }];
    let rights = 0;
    for (let i = 1; i <= rows; i++) {
        if (path[i - 1])
            rights += 1;
        const lefts = i - rights;
        points.push({ x: width / 2 + (rights - lefts) * (step / 2), y: top + i * gap });
    }
    const slot = path.filter(Boolean).length;
    points.push({
        x: width / 2 + (slot - (slots - 1) / 2) * step,
        y: top + rows * gap + 14 + slotH / 2,
    });
    // длина ломаной — скорость равномерна вдоль всей траектории
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
        const dx = points[i].x - points[i - 1].x;
        const dy = points[i].y - points[i - 1].y;
        lengths.push(lengths[i - 1] + Math.hypot(dx, dy));
    }
    const total = lengths[lengths.length - 1];
    const duration = 2300;
    const easeOut = (t) => 1 - Math.pow(1 - t, 2.6);
    ball.style.transition = "none";
    await new Promise((resolve) => {
        const startTime = performance.now();
        const frame = (now) => {
            const t = Math.min(1, (now - startTime) / duration);
            const eased = easeOut(t);
            const dist = eased * total;
            let seg = 1;
            while (seg < lengths.length - 1 && lengths[seg] < dist)
                seg += 1;
            const from = points[seg - 1];
            const to = points[seg];
            const span = lengths[seg] - lengths[seg - 1] || 1;
            const k = (dist - lengths[seg - 1]) / span;
            const x = from.x + (to.x - from.x) * k;
            const y = from.y + (to.y - from.y) * k;
            ball.style.transform = `translate(${x}px, ${y}px)`;
            if (t < 1)
                requestAnimationFrame(frame);
            else
                resolve();
        };
        requestAnimationFrame(frame);
    });
    // короткая пауза после остановки
    await sleep(260);
}
const MIN_LOADING_MS = 2000;
function stopDiceAnimation() {
    // Инкремент отменяет текущий забег зайца; сам DOM перерисуется через render().
    diceAnimToken += 1;
}
function stopLoadingAnimation() {
    if (loadingAnimation) {
        loadingAnimation.destroy();
        loadingAnimation = null;
    }
}
function playLoadingAnimation() {
    // Загрузка: мультяшная голова зайца + CSS-покачивание, Lottie не нужен.
    document.getElementById("loading-fallback")?.classList.remove("is-hidden");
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
let errorTimer = null;
function scheduleErrorClear(hasError) {
    if (!hasError) {
        if (errorTimer !== null) {
            window.clearTimeout(errorTimer);
            errorTimer = null;
        }
        return;
    }
    if (errorTimer !== null)
        window.clearTimeout(errorTimer);
    errorTimer = window.setTimeout(() => {
        errorTimer = null;
        store.clearError();
    }, 2600);
}
function render() {
    const snapshot = store.getSnapshot();
    scheduleErrorClear(Boolean(snapshot.error));
    // Пока кубик крутится, не перерисовываем экран — иначе анимация начнётся заново.
    if (giftShaking)
        return;
    if (ui.rolling && rollingMounted && ui.tab === mountedTab)
        return;
    if (plinkoRunning && ui.tab === mountedTab)
        return;
    if (coinFlipping && ui.tab === mountedTab)
        return;
    if (caseOverlayOpen) {
        // Самовосстановление: если оверлей уже исчез, а флаг остался,
        // не даём ему навсегда заблокировать навигацию и перерисовку.
        if (document.querySelector(".reel-overlay"))
            return;
        caseOverlayOpen = false;
    }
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
    const screen = renderScreen(snapshot, ui, actions);
    attachLiveWins(screen);
    const children = [screen];
    if (snapshot.error) {
        children.push(el("div", { class: "toast" }, snapshot.error));
    }
    children.push(tabBar(ui.tab, actions));
    stopDiceAnimation();
    stopLoadingAnimation();
    mount(root, ...children);
    rollingMounted = ui.rolling;
    mountedTab = ui.tab;
    if (ui.tab === "coin") {
        if (!coinFlipping)
            mountCoinStill();
    }
    else {
        stopCoinAnimation();
    }
    if (ui.tab === "gift") {
        mountGiftAnimation();
    }
    else {
        stopGiftAnimation();
    }
    syncPotPolling();
    syncGiftTimer();
}
let giftClaiming = false;
let giftShaking = false;
let giftTimer = null;
function formatGiftClock(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const h = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = total % 60;
    return [h, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}
function tickGiftTimer() {
    if (ui.tab !== "gift")
        return;
    const node = document.querySelector("[data-gift-timer]");
    const nextAt = node ? Number(node.dataset.nextAt ?? 0) : 0;
    if (!node || !nextAt) {
        render();
        return;
    }
    const remaining = nextAt - Date.now();
    if (remaining <= 0) {
        render();
        return;
    }
    node.textContent = formatGiftClock(remaining);
}
function syncGiftTimer() {
    const need = ui.tab === "gift";
    if (need && giftTimer === null) {
        giftTimer = window.setInterval(tickGiftTimer, 1000);
    }
    else if (!need && giftTimer !== null) {
        window.clearInterval(giftTimer);
        giftTimer = null;
    }
}
let potTimer = null;
function updatePotClocks() {
    for (const node of document.querySelectorAll("[data-pot-ends-at]")) {
        const endsAt = Number(node.dataset.potEndsAt);
        if (!Number.isFinite(endsAt))
            continue;
        node.textContent = potClock((endsAt - Date.now()) / 1000);
    }
}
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
window.setInterval(updatePotClocks, 1000);
startLiveWins(() => store.fetchLiveWins(), (win) => {
    if (win.game !== "pot")
        return;
    haptic("success");
    showWinBanner({ amountNano: win.amountNano, game: "Котёл" });
});
void store.init();
const tg = telegram();
tg.ready();
tg.expand();
tg.setHeaderColor?.("#1B1546");
tg.setBackgroundColor?.("#1B1546");
// Bot API 8.0+: раскрываем мини-апп на весь экран, если клиент это умеет.
if (!tg.isFullscreen && tg.isVersionAtLeast?.("8.0")) {
    try {
        tg.requestFullscreen?.();
    }
    catch {
        // старый клиент или fullscreen недоступен — остаёмся в обычном режиме
    }
}
if (!isRealTelegram()) {
    console.info("[demo] Telegram WebApp не найден — работаем в браузере");
}
