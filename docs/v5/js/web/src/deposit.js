/**
 * Шит пополнения баланса.
 * Пока два способа: Telegram Stars (реальная оплата через бота) и
 * сдача Telegram-подарка через уже существующий выкуп.
 */
import { clear, el } from "./dom.js";
import { fmt } from "./store.js";
import { haptic, openInvoice } from "./telegram.js";
let closeCurrent = null;
function sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
}
function formatStars(value) {
    return value.toLocaleString("ru-RU");
}
export function openDepositSheet(options) {
    closeCurrent?.();
    const { balance, onCreateStars, onStarsStatus, onGift, onTon, onCompleted } = options;
    let selectedStars = 100;
    let mode = "form";
    let busy = false;
    let error = "";
    let notice = "";
    let invoiceId = null;
    let paidStars = 0;
    let polling = false;
    let waitingText = "";
    let closed = false;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overlay = el("div", { class: "reel-overlay gift-trade-overlay deposit-overlay" });
    const dialog = el("div", {
        class: "gift-trade deposit",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "deposit-title",
        tabindex: "-1",
    });
    overlay.append(dialog);
    document.body.append(overlay);
    function cleanup() {
        window.removeEventListener("keydown", onKey);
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
        return el("div", { class: "gift-trade__head" }, el("div", {}, el("div", { class: "gift-trade__caption" }, caption), el("h3", { class: "gift-trade__title", id: "deposit-title" }, "Пополнение")), el("button", {
            class: "gift-trade__close",
            type: "button",
            "aria-label": "Закрыть",
            disabled: busy || polling || undefined,
            onClick: close,
        }, "×"));
    }
    function renderForm() {
        const amountInput = el("input", {
            class: "deposit__amount-input",
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            value: String(selectedStars),
            disabled: busy || undefined,
            "aria-label": "Сумма пополнения в Telegram Stars",
        });
        const chips = [10, 50, 100, 250, 500, 1000].map((value) => el("button", {
            class: "deposit__chip",
            type: "button",
            disabled: busy || undefined,
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                selectedStars = value;
                amountInput.value = String(value);
                syncStars();
            },
        }, String(value)));
        const payButton = el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                void startStarsPayment();
            },
        }, "");
        function syncStars() {
            for (const chip of chips) {
                chip.classList.toggle("is-active", Number(chip.textContent) === selectedStars);
            }
            const valid = Number.isInteger(selectedStars) && selectedStars >= 1 && selectedStars <= 10_000;
            payButton.disabled = busy || !valid;
            payButton.textContent = busy
                ? "Создаём счёт…"
                : valid
                    ? `Оплатить ${formatStars(selectedStars)} Stars`
                    : "Введи сумму от 1 до 10 000";
        }
        amountInput.addEventListener("input", () => {
            const digits = amountInput.value.replace(/[^\d]/g, "");
            selectedStars = digits ? Number(digits) : 0;
            syncStars();
        });
        syncStars();
        dialog.append(header("Пополнение баланса"), el("div", { class: "deposit__balance" }, el("span", {}, "Текущий баланс"), el("strong", {}, `${fmt(balance)} ⭐`)), el("div", { class: "deposit__methods" }, el("div", { class: "deposit__method" }, el("div", { class: "deposit__method-head" }, el("span", { class: "deposit__method-icon", "aria-hidden": "true" }, "⭐"), el("div", {}, el("strong", { class: "deposit__method-title" }, "Telegram Stars"), el("span", { class: "deposit__method-desc" }, "1 Telegram Star = 1 ⭐"))), el("div", { class: "deposit__chips" }, ...chips), el("label", { class: "deposit__custom" }, el("span", {}, "Своя сумма"), amountInput), payButton, el("p", { class: "gift-trade__note" }, "Оплата проходит в Telegram. После подтверждения ⭐ придут на баланс автоматически.")), el("div", { class: "deposit__method deposit__method--ton" }, el("div", { class: "deposit__method-head" }, el("span", {
            class: "deposit__method-icon deposit__method-icon--ton",
            "aria-hidden": "true",
        }, "TON"), el("div", {}, el("strong", { class: "deposit__method-title" }, "TON Connect"), el("span", { class: "deposit__method-desc" }, "Пополнение в TON через кошелёк"))), el("button", {
            class: "btn btn--ghost",
            type: "button",
            disabled: busy || undefined,
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                close();
                onTon();
            },
        }, "Пополнить в TON"), el("p", { class: "gift-trade__note" }, "Минимум 100 ⭐. TON отправляется через TON Connect; внутренние ⭐ придут после подтверждения транзакции в сети.")), el("div", { class: "deposit__method deposit__method--gift" }, el("div", { class: "deposit__method-head" }, el("img", { class: "deposit__gift-art", src: "./gift-400.webp", alt: "" }), el("div", {}, el("strong", { class: "deposit__method-title" }, "Telegram-подарок"), el("span", { class: "deposit__method-desc" }, "Сдать unique-подарок из профиля за внутренние ⭐"))), el("button", {
            class: "btn btn--ghost",
            type: "button",
            disabled: busy || undefined,
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                close();
                onGift();
            },
        }, "Выбрать подарок"), el("p", { class: "gift-trade__note" }, "Работает для подарков не из TON: такие можно передать в Telegram. Оценка — последняя продажа на маркете −25%."))), ...(notice ? [el("div", { class: "deposit__notice" }, notice)] : []), ...(error
            ? [el("div", { class: "gift-trade__error", role: "alert", "aria-live": "assertive" }, error)]
            : []));
    }
    function renderWaiting() {
        dialog.append(header("Оплата прошла"), el("div", { class: "deposit__result" }, el("span", { class: "deposit__result-mark", "aria-hidden": "true" }, "⭐"), el("strong", { class: "deposit__result-sum" }, `+${formatStars(paidStars)} ⭐`), el("p", { class: "deposit__result-text" }, waitingText)), ...(polling
            ? []
            : [
                el("div", { class: "gift-trade__actions" }, el("button", {
                    class: "btn btn--primary",
                    type: "button",
                    onClick: () => {
                        haptic("light");
                        void waitForStars();
                    },
                }, "Проверить ещё раз"), el("button", {
                    class: "nft-sell__link-btn",
                    type: "button",
                    onClick: close,
                }, "Закрыть")),
            ]));
    }
    function renderSuccess() {
        dialog.append(header("Баланс пополнен"), el("div", { class: "deposit__result deposit__result--success" }, el("span", { class: "deposit__result-mark deposit__result-mark--success", "aria-hidden": "true" }, "✓"), el("strong", { class: "deposit__result-sum" }, `+${formatStars(paidStars)} ⭐`), el("p", { class: "deposit__result-text" }, "Telegram Stars зачислены на внутренний баланс.")), el("div", { class: "gift-trade__actions" }, el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: close,
        }, "Готово")));
    }
    function render() {
        if (closed)
            return;
        clear(dialog);
        if (mode === "form")
            renderForm();
        else if (mode === "waiting")
            renderWaiting();
        else
            renderSuccess();
    }
    function handleInvoiceStatus(status) {
        if (closed)
            return;
        if (status === "paid") {
            busy = false;
            error = "";
            notice = "";
            mode = "waiting";
            waitingText = "Оплата прошла. Зачисляем ⭐…";
            render();
            void waitForStars();
            return;
        }
        busy = false;
        if (status === "cancelled") {
            error = "";
            notice = "Оплата отменена.";
        }
        else {
            notice = "";
            error = "Оплата не прошла. Попробуй ещё раз.";
            haptic("error");
        }
        mode = "form";
        render();
    }
    async function startStarsPayment() {
        if (busy)
            return;
        if (!Number.isInteger(selectedStars) || selectedStars < 1 || selectedStars > 10_000) {
            error = "Сумма должна быть от 1 до 10 000 ⭐";
            notice = "";
            render();
            return;
        }
        busy = true;
        error = "";
        notice = "";
        render();
        try {
            const invoice = await onCreateStars(selectedStars);
            if (closed)
                return;
            invoiceId = invoice.invoiceId;
            paidStars = invoice.stars;
            try {
                openInvoice(invoice.url, (status) => handleInvoiceStatus(status));
            }
            catch (reason) {
                busy = false;
                error = reason instanceof Error ? reason.message : "Не удалось открыть оплату";
                haptic("error");
                render();
            }
        }
        catch (reason) {
            if (closed)
                return;
            busy = false;
            error = reason instanceof Error ? reason.message : "Не удалось создать счёт";
            haptic("error");
            render();
        }
    }
    async function waitForStars() {
        if (polling || closed || !invoiceId)
            return;
        polling = true;
        waitingText = "Оплата прошла. Зачисляем ⭐…";
        mode = "waiting";
        render();
        let paid = false;
        for (let attempt = 0; attempt < 20 && !closed; attempt += 1) {
            await sleep(1000);
            if (closed)
                return;
            try {
                const status = await onStarsStatus(invoiceId);
                if (status.status === "paid") {
                    paid = true;
                    break;
                }
                if (status.status === "failed") {
                    polling = false;
                    busy = false;
                    mode = "form";
                    error = "Платёж не прошёл.";
                    notice = "";
                    haptic("error");
                    render();
                    return;
                }
            }
            catch {
                // Сеть может моргнуть; пробуем ещё раз до конца таймера.
            }
        }
        polling = false;
        if (closed)
            return;
        if (paid) {
            mode = "success";
            busy = false;
            render();
            if (onCompleted)
                onCompleted(paidStars);
            return;
        }
        waitingText = "Оплата прошла, но зачисление ещё не подтверждено. Подожди немного и проверь ещё раз.";
        render();
    }
    render();
    dialog.focus();
}
