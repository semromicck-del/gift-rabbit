/**
 * 2D-анимация броска Dice: заяц-маркер прыгает по шкале к результату сервера.
 *
 * Позиция зайца = roll × 100, порог = chance × 100. Никаких случайных чисел
 * на клиенте: куда прыгать, приходит с сервера.
 */
const clampPercent = (value) => Math.min(100, Math.max(0, value));
const formatPercent = (value) => clampPercent(value).toFixed(2).replace(".", ",");
export async function animateDiceRoll(targetPromise, isCancelled) {
    const stage = document.getElementById("dice-stage");
    const rabbit = document.getElementById("dice-rabbit");
    const valueEl = document.getElementById("dice-value");
    const labelEl = document.getElementById("dice-label");
    const threshold = document.getElementById("dice-threshold");
    const zone = stage?.querySelector(".dice-scale__zone");
    const mark = stage?.querySelector(".dice-scale__mark");
    if (!stage || !rabbit || !valueEl || !labelEl || !threshold || !zone || !mark) {
        return targetPromise;
    }
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const setRabbit = (position, lift = 0, sx = 1, sy = 1, tilt = 0) => {
        rabbit.style.left = `${clampPercent(position)}%`;
        rabbit.style.transform = `translateX(-50%) translateY(${-lift}px) rotate(${tilt}deg) scale(${sx}, ${sy})`;
    };
    const animate = (ms, fn) => new Promise((resolve) => {
        const started = performance.now();
        const frame = (now) => {
            if (isCancelled()) {
                resolve();
                return;
            }
            const t = Math.min(1, Math.max(0, (now - started) / ms));
            fn(t);
            if (t < 1)
                requestAnimationFrame(frame);
            else
                resolve();
        };
        requestAnimationFrame(frame);
    });
    const applyChance = (target) => {
        const chance = clampPercent(target.chance * 100);
        zone.style.width = `${chance}%`;
        mark.style.left = `${chance}%`;
        const multiplier = target.chance > 0 ? (1 / target.chance) * 0.985 : 0;
        threshold.textContent = `нужно меньше ${chance.toFixed(0)} · выплата ×${multiplier
            .toFixed(2)
            .replace(".", ",")}`;
    };
    const finalize = (target) => {
        const position = clampPercent(target.roll * 100);
        stage.classList.remove("is-win", "is-lose");
        stage.classList.add(target.win ? "is-win" : "is-lose");
        labelEl.classList.remove("stage__label--running");
        labelEl.textContent = target.win ? "победа" : "мимо";
        valueEl.textContent = formatPercent(position);
        setRabbit(position);
    };
    if (calm) {
        const target = await targetPromise;
        if (!target || isCancelled())
            return null;
        applyChance(target);
        finalize(target);
        return target;
    }
    // 1. замах: заяц приседает и наклоняется
    const windUp = animate(180, (t) => {
        const k = t * t;
        setRabbit(0, 0, 1 + 0.06 * k, 1 - 0.1 * k, -2 * k);
    });
    // сервер обычно отвечает быстрее, чем длится замах
    const [target] = await Promise.all([targetPromise, windUp]);
    if (isCancelled())
        return null;
    if (!target) {
        setRabbit(0);
        return null;
    }
    applyChance(target);
    const end = clampPercent(target.roll * 100);
    valueEl.textContent = formatPercent(0);
    setRabbit(0);
    // 2. три затухающих прыжка до результата; число бежит вместе с зайцем
    await animate(900, (t) => {
        const progress = 1 - Math.pow(1 - t, 2.2);
        const position = end * progress;
        const hops = t * 3;
        const lift = Math.abs(Math.sin(hops * Math.PI)) * 18 * (1 - 0.22 * t);
        const stretch = Math.min(1, lift / 18);
        const tilt = Math.sin(t * Math.PI * 6) * 2.5 * (1 - t * 0.5);
        setRabbit(position, lift, 1 - 0.035 * stretch, 1 + 0.045 * stretch, tilt);
        valueEl.textContent = formatPercent(position);
    });
    if (isCancelled())
        return null;
    // 3. мягкое приземление
    await animate(160, (t) => {
        const w = Math.sin(t * Math.PI);
        setRabbit(end, 0, 1 + 0.07 * w, 1 - 0.08 * w);
    });
    if (isCancelled())
        return null;
    // 4. короткая пауза с вердиктом, затем экран результата
    finalize(target);
    await animate(140, () => undefined);
    return target;
}
