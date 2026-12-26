/**
 * Шит пополнения через TON Connect.
 * Кошелёк отправляет TON на казначейский адрес с комментарием-заявкой;
 * зачисление внутренних ⭐ происходит только после проверки перевода на сервере.
 */
import { clear, el } from "./dom.js";
import { fmt, } from "./store.js";
import { haptic } from "./telegram.js";
import { getTonConnect, tonChain } from "./tonConnect.js";
const NANO = 1000000000n;
let closeCurrent = null;
function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}
function formatStars(value) {
    return value.toLocaleString("ru-RU");
}
function quoteTonNano(stars, starsPerTon) {
    const rate = BigInt(Math.max(1, Math.round(starsPerTon)));
    return (BigInt(Math.max(0, Math.round(stars))) * NANO + rate - 1n) / rate;
}
function formatTonNano(nano) {
    const whole = nano / NANO;
    const fraction = (nano % NANO)
        .toString()
        .padStart(9, "0")
        .slice(0, 4)
        .replace(/0+$/, "");
    return fraction ? `${whole},${fraction}` : whole.toString();
}
function shortAddress(address) {
    if (address.length <= 12)
        return address;
    return `${address.slice(0, 6)}…${address.slice(-6)}`;
}
function friendlyError(error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/reject|cancel|отмен/i.test(message))
        return "Ты отменил действие в кошельке.";
    if (/TON Connect не загрузился/i.test(message))
        return message;
    return message || "Не удалось выполнить действие";
}
export function openTonDepositSheet(options) {
    closeCurrent?.();
    const { balance, loadConfig, createDeposit, getStatus, onCompleted } = options;
    let config = null;
    let ui = null;
    let mode = "loading";
    let selectedStars = 100;
    let busy = false;
    let busyLabel = "";
    let polling = false;
    let closed = false;
    let error = "";
    let notice = "";
    let unavailableReason = "";
    let invoiceId = null;
    let paidStars = 0;
    let waitingText = "";
    let unsubscribe = null;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overlay = el("div", { class: "reel-overlay gift-trade-overlay deposit-overlay" });
    const dialog = el("div", {
        class: "gift-trade deposit ton-deposit",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "ton-deposit-title",
        tabindex: "-1",
    });
    overlay.append(dialog);
    document.body.append(overlay);
    function cleanup() {
        window.removeEventListener("keydown", onKey);
        unsubscribe?.();
        unsubscribe = null;
        ui?.closeModal();
        overlay.remove();
        if (closeCurrent === close)
            closeCurrent = null;
        previousFocus?.focus?.();
    }
    function close() {
        if (busy || polling)
            return;
        closed = true;
        cleanup();
    }
    function onKey(event) {
        if (event.key === "Escape")
            close();
    }
    closeCurrent = close;
    window.addEventListener("keydown", onKey);
    overlay.addEventListener("click", (event) => {
        if (event.target === overlay)
            close();
    });
    function header(caption) {
        return el("div", { class: "gift-trade__head" }, el("div", {}, el("div", { class: "gift-trade__caption" }, caption), el("h3", { class: "gift-trade__title", id: "ton-deposit-title" }, "Пополнение TON")), el("button", {
            class: "gift-trade__close",
            type: "button",
            "aria-label": "Закрыть",
            disabled: busy || polling || undefined,
            onClick: close,
        }, "×"));
    }
    function renderLoading() {
        dialog.append(header("TON Connect"), el("div", { class: "deposit__notice" }, "Загружаем TON-пополнение…"));
    }
    function renderUnavailable() {
        dialog.append(header("TON Connect"), el("div", { class: "deposit__notice" }, unavailableReason || "TON-пополнение пока недоступно."), ...(error
            ? [el("div", { class: "gift-trade__error", role: "alert" }, error)]
            : []));
    }
    function renderForm() {
        if (!config) {
            renderLoading();
            return;
        }
        if (!config.enabled) {
            unavailableReason = "TON-пополнение пока не настроено.";
            renderUnavailable();
            return;
        }
        const min = config.minStars;
        const max = config.maxStars;
        const rate = config.starsPerTon;
        const connected = Boolean(ui?.connected && ui.account);
        const presets = Array.from(new Set([min, 250, 500, 1000, 2500]))
            .filter((value) => value >= min && value <= max)
            .sort((a, b) => a - b);
        const amountInput = el("input", {
            class: "deposit__amount-input",
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            value: String(selectedStars),
            disabled: busy || undefined,
            "aria-label": "Сумма зачисления в звёздах",
        });
        const quote = el("div", { class: "ton-deposit__quote" });
        const payButton = el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                void startTon();
            },
        }, "");
        const chips = presets.map((value) => el("button", {
            class: "deposit__chip",
            type: "button",
            disabled: busy || undefined,
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                selectedStars = value;
                amountInput.value = String(value);
                syncForm();
            },
        }, String(value)));
        function syncForm() {
            for (const chip of chips) {
                chip.classList.toggle("is-active", Number(chip.textContent) === selectedStars);
            }
            const valid = Number.isInteger(selectedStars) && selectedStars >= min && selectedStars <= max;
            const ton = formatTonNano(quoteTonNano(selectedStars, rate));
            quote.replaceChildren(el("span", {}, "К оплате"), el("strong", {}, valid ? `${ton} TON` : "—"));
            payButton.disabled = busy || !ui || !valid;
            if (busy) {
                payButton.textContent = busyLabel || "Подожди…";
            }
            else if (!ui) {
                payButton.textContent = "TON Connect недоступен";
            }
            else if (!connected) {
                payButton.textContent = "Подключить TON-кошелёк";
            }
            else if (!valid) {
                payButton.textContent = `Введи сумму от ${formatStars(min)} до ${formatStars(max)} ⭐`;
            }
            else {
                payButton.textContent = `Отправить ${ton} TON`;
            }
        }
        amountInput.addEventListener("input", () => {
            const digits = amountInput.value.replace(/[^\d]/g, "");
            selectedStars = digits ? Number(digits) : 0;
            syncForm();
        });
        dialog.append(header("TON Connect"), el("div", { class: "deposit__balance" }, el("span", {}, "Текущий баланс"), el("strong", {}, `${fmt(balance)} ⭐`)), ...(ui?.account
            ? [
                el("div", { class: "ton-deposit__wallet" }, "Кошелёк: ", el("strong", {}, shortAddress(ui.account.address))),
            ]
            : []), el("div", { class: "deposit__custom" }, el("span", {}, "Сумма зачисления"), amountInput), el("div", { class: "deposit__chips" }, ...chips), quote, payButton, el("p", { class: "gift-trade__note" }, `Курс: 1 TON = ${formatStars(rate)} ⭐. Минимум: ${formatStars(min)} ⭐. ` +
            "TON отправляется через TON Connect; комиссию сети оплачивает кошелёк. " +
            "Внутренние ⭐ придут после подтверждения перевода."), ...(notice ? [el("div", { class: "deposit__notice" }, notice)] : []), ...(error
            ? [el("div", { class: "gift-trade__error", role: "alert", "aria-live": "assertive" }, error)]
            : []), ...(!ui
            ? [
                el("div", { class: "deposit__notice" }, "TON Connect не загрузился. Обнови приложение и попробуй снова."),
            ]
            : []));
        syncForm();
    }
    function renderWaiting() {
        dialog.append(header("TON-перевод отправлен"), el("div", { class: "deposit__result" }, el("span", { class: "deposit__result-mark", "aria-hidden": "true" }, "◆"), el("strong", { class: "deposit__result-sum" }, `+${formatStars(paidStars)} ⭐`), el("p", { class: "deposit__result-text" }, waitingText)), ...(polling
            ? []
            : [
                el("div", { class: "gift-trade__actions" }, el("button", {
                    class: "btn btn--primary",
                    type: "button",
                    onClick: () => {
                        haptic("light");
                        void waitForTon();
                    },
                }, "Проверить ещё раз"), el("button", {
                    class: "nft-sell__link-btn",
                    type: "button",
                    onClick: close,
                }, "Закрыть")),
            ]), ...(error
            ? [el("div", { class: "gift-trade__error", role: "alert", "aria-live": "assertive" }, error)]
            : []));
    }
    function renderSuccess() {
        dialog.append(header("Баланс пополнен"), el("div", { class: "deposit__result deposit__result--success" }, el("span", {
            class: "deposit__result-mark deposit__result-mark--success",
            "aria-hidden": "true",
        }, "✓"), el("strong", { class: "deposit__result-sum" }, `+${formatStars(paidStars)} ⭐`), el("p", { class: "deposit__result-text" }, "TON-перевод подтверждён. Внутренние ⭐ зачислены на баланс.")), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: close,
        }, "Готово")));
    }
    function render() {
        if (closed)
            return;
        clear(dialog);
        if (mode === "loading")
            renderLoading();
        else if (mode === "form")
            renderForm();
        else if (mode === "waiting")
            renderWaiting();
        else if (mode === "success")
            renderSuccess();
        else
            renderUnavailable();
    }
    async function startTon() {
        if (busy)
            return;
        if (!config)
            return;
        if (!ui) {
            error = "TON Connect не загрузился. Обнови приложение.";
            mode = "form";
            render();
            return;
        }
        if (!ui.connected || !ui.account) {
            busy = true;
            busyLabel = "Открываем кошелёк…";
            error = "";
            notice = "";
            render();
            try {
                await ui.openModal();
                notice = "Подключи TON-кошелёк и вернись в приложение.";
            }
            catch (reason) {
                error = friendlyError(reason);
                haptic("error");
            }
            finally {
                busy = false;
                render();
            }
            return;
        }
        const min = config.minStars;
        const max = config.maxStars;
        if (!Number.isInteger(selectedStars) ||
            selectedStars < min ||
            selectedStars > max) {
            error = `Сумма должна быть от ${formatStars(min)} до ${formatStars(max)} ⭐`;
            notice = "";
            mode = "form";
            render();
            return;
        }
        const expectedChain = tonChain(config.network);
        const actualChain = ui.account.chain ? String(ui.account.chain) : "";
        if (actualChain && actualChain !== expectedChain) {
            error =
                config.network === "testnet"
                    ? "Переключи TON-кошелёк на Testnet."
                    : "Переключи TON-кошелёк на Mainnet.";
            notice = "";
            mode = "form";
            render();
            return;
        }
        busy = true;
        busyLabel = "Готовим перевод…";
        error = "";
        notice = "";
        render();
        try {
            const intent = await createDeposit(selectedStars);
            if (closed)
                return;
            invoiceId = intent.invoiceId;
            paidStars = intent.stars;
            busyLabel = "Отправляем в кошелёк…";
            render();
            await ui.sendTransaction({
                validUntil: Math.floor(Date.now() / 1000) + 300,
                network: expectedChain,
                messages: [
                    {
                        address: intent.address,
                        amount: intent.amountNano,
                        payload: intent.payload,
                    },
                ],
            });
            if (closed)
                return;
            busy = false;
            polling = false;
            mode = "waiting";
            waitingText = "Транзакция отправлена. Ждём подтверждения сети…";
            notice = "";
            error = "";
            render();
            void waitForTon();
        }
        catch (reason) {
            if (closed)
                return;
            busy = false;
            mode = "form";
            error = friendlyError(reason);
            notice = "";
            haptic("error");
            render();
        }
    }
    async function waitForTon() {
        if (polling || closed || !invoiceId)
            return;
        polling = true;
        mode = "waiting";
        waitingText = "Проверяем перевод в сети TON…";
        error = "";
        render();
        let paid = false;
        for (let attempt = 0; attempt < 30 && !closed; attempt += 1) {
            await sleep(2000);
            if (closed)
                return;
            try {
                const status = await getStatus(invoiceId);
                if (status.status === "paid") {
                    paid = true;
                    break;
                }
                if (status.status === "failed") {
                    polling = false;
                    mode = "form";
                    busy = false;
                    error = "Перевод не был принят. Проверь кошелёк и попробуй снова.";
                    notice = "";
                    haptic("error");
                    render();
                    return;
                }
            }
            catch {
                // Сеть может моргнуть; продолжаем опрос до таймаута.
            }
        }
        polling = false;
        if (closed)
            return;
        if (paid) {
            mode = "success";
            busy = false;
            render();
            haptic("success");
            onCompleted?.(paidStars);
            return;
        }
        waitingText = "Перевод ещё не подтверждён. Подожди немного и проверь ещё раз.";
        render();
    }
    async function init() {
        try {
            const loaded = await loadConfig();
            if (closed)
                return;
            config = loaded;
            selectedStars = loaded.minStars;
            if (!loaded.enabled) {
                unavailableReason = "TON-пополнение пока не настроено.";
                mode = "unavailable";
                render();
                return;
            }
            try {
                ui = getTonConnect({
                    twaReturnUrl: loaded.twaReturnUrl,
                    network: loaded.network,
                });
            }
            catch {
                ui = null;
            }
            if (!ui) {
                unavailableReason = "TON Connect не загрузился. Обнови приложение.";
                mode = "unavailable";
                render();
                return;
            }
            unsubscribe = ui.onStatusChange(() => {
                if (!closed && (mode === "form" || mode === "waiting"))
                    render();
            });
            mode = "form";
            render();
        }
        catch (reason) {
            if (closed)
                return;
            error = friendlyError(reason);
            unavailableReason = "Не удалось загрузить TON-пополнение.";
            mode = "unavailable";
            render();
        }
    }
    render();
    void init();
    dialog.focus();
}
