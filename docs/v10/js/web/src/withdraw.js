/**
 * Шит ручного вывода звёзд в TON.
 * Заявка создаётся сразу, звёзды резервируются на сервере; выплату
 * подтверждает администратор в Telegram.
 */
import { clear, el } from "./dom.js";
import { fmt } from "./store.js";
import { haptic } from "./telegram.js";
let closeCurrent = null;
const NANO = 1000000000n;
const CHIPS = [2000, 5000, 10000, 25000];
function formatAmount(value) {
    return value.toLocaleString("ru-RU");
}
function formatTon(stars, starsPerTon) {
    if (stars <= 0 || starsPerTon <= 0)
        return "—";
    const tonNano = (BigInt(stars) * NANO) / BigInt(Math.round(starsPerTon));
    const int = tonNano / NANO;
    const frac = (tonNano % NANO).toString().padStart(9, "0").replace(/0+$/, "");
    return `${int}${frac ? `.${frac}` : ""}`;
}
function formatTimeLeft(ms) {
    const totalMinutes = Math.max(1, Math.ceil(ms / 60_000));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    if (hours <= 0)
        return `${minutes} мин`;
    return minutes > 0 ? `${hours} ч ${minutes} мин` : `${hours} ч`;
}
export function openWithdrawSheet(options) {
    closeCurrent?.();
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let info = null;
    let selectedStars = 0;
    let address = "";
    let busy = false;
    let loading = true;
    let error = "";
    const overlay = el("div", { class: "reel-overlay gift-trade-overlay withdraw-overlay" });
    const dialog = el("div", {
        class: "gift-trade withdraw-sheet",
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": "withdraw-title",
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
        if (busy)
            return;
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
    function header() {
        return el("div", { class: "gift-trade__head" }, el("div", {}, el("div", { class: "gift-trade__caption" }, "Профиль"), el("h3", { class: "gift-trade__title", id: "withdraw-title" }, "Вывод средств")), el("button", {
            class: "gift-trade__close",
            type: "button",
            "aria-label": "Закрыть",
            disabled: busy || undefined,
            onClick: close,
        }, "×"));
    }
    function setBusy(value) {
        busy = value;
    }
    function renderPending(request) {
        clear(dialog);
        dialog.append(header(), el("div", { class: "withdraw__status" }, el("div", { class: "withdraw__status-title" }, "Заявка ожидает выплаты"), el("div", { class: "withdraw__status-row" }, el("span", {}, "Номер"), el("strong", {}, request.id)), el("div", { class: "withdraw__status-row" }, el("span", {}, "Сумма"), el("strong", {}, `${formatAmount(request.stars)} ⭐`)), el("div", { class: "withdraw__status-row" }, el("span", {}, "К выплате"), el("strong", {}, `${formatTon(request.stars, request.starsPerTon)} TON`)), el("div", { class: "withdraw__status-address" }, request.address)), el("p", { class: "gift-trade__note" }, "Звёзды уже зарезервированы. Когда администратор отправит TON и подтвердит выплату, заявка закроется."), el("button", { class: "btn btn--primary", type: "button", onClick: close }, "Понятно"));
    }
    function renderCooldown(latest, current) {
        const paidAt = latest.processedAt ?? latest.createdAt;
        const left = paidAt + current.cooldownMs - Date.now();
        clear(dialog);
        dialog.append(header(), el("div", { class: "withdraw__status" }, el("div", { class: "withdraw__status-title" }, "Вывод уже был сегодня"), el("div", { class: "withdraw__status-row" }, el("span", {}, "Сумма"), el("strong", {}, `${formatAmount(latest.stars)} ⭐`)), el("div", { class: "withdraw__status-row" }, el("span", {}, "К выплате"), el("strong", {}, `${formatTon(latest.stars, latest.starsPerTon)} TON`)), latest.txHash
            ? el("div", { class: "withdraw__status-address" }, `Tx: ${latest.txHash}`)
            : null), ...(latest.message ? [el("p", { class: "gift-trade__note" }, latest.message)] : []), el("p", { class: "gift-trade__note" }, `Следующий вывод будет доступен через ${formatTimeLeft(left)}.`), el("button", { class: "btn btn--primary", type: "button", onClick: close }, "Понятно"));
    }
    function renderForm(current, latest) {
        selectedStars = selectedStars > 0 ? selectedStars : current.minStars;
        const min = current.minStars;
        const rate = current.starsPerTon;
        const amountInput = el("input", {
            class: "deposit__amount-input",
            type: "text",
            inputmode: "numeric",
            autocomplete: "off",
            value: selectedStars > 0 ? String(selectedStars) : "",
            disabled: busy || undefined,
            "aria-label": "Сумма вывода в звёздах",
        });
        const addressInput = el("input", {
            class: "withdraw__address",
            type: "text",
            autocomplete: "off",
            spellcheck: "false",
            placeholder: "UQ… или EQ…",
            value: address,
            disabled: busy || undefined,
            "aria-label": "TON-адрес для вывода",
        });
        const chips = CHIPS.map((value) => el("button", {
            class: `deposit__chip${selectedStars === value ? " is-active" : ""}`,
            type: "button",
            disabled: busy || BigInt(value) * NANO > options.balance || undefined,
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                selectedStars = value;
                amountInput.value = String(value);
                sync();
            },
        }, formatAmount(value)));
        const estimate = el("strong", {}, "—");
        const submit = el("button", {
            class: "btn btn--primary",
            type: "button",
            onClick: () => {
                if (busy)
                    return;
                haptic("light");
                void submitRequest();
            },
        }, "Создать заявку");
        function sync() {
            for (const chip of chips) {
                chip.classList.toggle("is-active", Number(chip.textContent?.replace(/\s/g, "")) === selectedStars);
            }
            const enough = BigInt(selectedStars || 0) * NANO <= options.balance;
            const valid = Number.isInteger(selectedStars) &&
                selectedStars >= min &&
                enough &&
                address.trim().length > 0;
            submit.disabled = busy || !valid;
            submit.textContent = busy ? "Создаём…" : "Создать заявку";
            estimate.textContent =
                selectedStars >= min ? `${formatTon(selectedStars, rate)} TON` : "—";
        }
        amountInput.addEventListener("input", () => {
            const digits = amountInput.value.replace(/[^\d]/g, "");
            selectedStars = digits ? Number(digits) : 0;
            sync();
        });
        addressInput.addEventListener("input", () => {
            address = addressInput.value;
            sync();
        });
        sync();
        clear(dialog);
        dialog.append(header(), el("div", { class: "deposit__balance" }, el("span", {}, "Доступно"), el("strong", {}, `${fmt(options.balance)} ⭐`)), el("div", { class: "deposit__method" }, el("div", { class: "deposit__method-head" }, el("span", { class: "deposit__method-icon deposit__method-icon--ton", "aria-hidden": "true" }, "TON"), el("div", {}, el("strong", { class: "deposit__method-title" }, "Вывод в TON"), el("span", { class: "deposit__method-desc" }, `${formatAmount(min)} ⭐ минимум · раз в 24 часа`))), latest?.status === "rejected"
            ? el("div", { class: "withdraw__rejected" }, `Предыдущая заявка отклонена${latest.rejectReason ? `: ${latest.rejectReason}` : ""}. Звёзды возвращены.`)
            : null, el("div", { class: "deposit__chips" }, ...chips), el("label", { class: "deposit__custom" }, el("span", {}, "Своя сумма"), amountInput), el("label", { class: "withdraw__field" }, el("span", {}, "TON-адрес"), addressInput), el("div", { class: "deposit__balance" }, el("span", {}, "К выплате"), estimate), el("p", { class: "gift-trade__note" }, `1 ⭐ = 1 Telegram Star. Курс вывода: ${formatAmount(rate)} ⭐ = 1 TON. Сеть — TON; адрес должен быть в TON.`), submit), el("p", { class: "gift-trade__note" }, "Звёзды замораживаются сразу после создания заявки."));
    }
    function render() {
        if (loading) {
            clear(dialog);
            dialog.append(header(), el("div", { class: "deposit__notice" }, "Загружаем заявки…"));
            return;
        }
        if (!info) {
            clear(dialog);
            dialog.append(header(), el("div", { class: "withdraw__error" }, error || "Не удалось загрузить заявки"), el("button", { class: "btn btn--primary", type: "button", onClick: close }, "Закрыть"));
            return;
        }
        if (error) {
            clear(dialog);
            dialog.append(header(), el("div", { class: "withdraw__error" }, error), el("button", {
                class: "btn btn--primary",
                type: "button",
                onClick: () => {
                    error = "";
                    render();
                },
            }, "Понятно"));
            return;
        }
        const pending = info.requests.find((request) => request.status === "pending");
        if (pending) {
            renderPending(pending);
            return;
        }
        const latest = info.requests[0];
        const cooldownLeft = latest?.status === "paid"
            ? (latest.processedAt ?? latest.createdAt) + info.cooldownMs - Date.now()
            : 0;
        if (latest && cooldownLeft > 0) {
            renderCooldown(latest, info);
            return;
        }
        renderForm(info, latest);
    }
    async function submitRequest() {
        if (busy)
            return;
        setBusy(true);
        error = "";
        render();
        try {
            const result = await options.onCreate(selectedStars, address.trim());
            info = result.info;
            haptic("success");
        }
        catch (err) {
            error = err instanceof Error ? err.message : String(err);
        }
        finally {
            setBusy(false);
            render();
        }
    }
    void (async () => {
        try {
            info = await options.onLoad();
            loading = false;
            render();
        }
        catch (err) {
            loading = false;
            error = err instanceof Error ? err.message : String(err);
            render();
        }
    })();
    render();
}
