/**
 * 3D-кубик для броска в Dice.
 *
 * Взято из star-dice.html и адаптировано под приложение:
 * - нет встроенной кнопки и текста результата — бросок запускает экран;
 * - целевая грань приходит снаружи (по результату сервера);
 * - уважается prefers-reduced-motion.
 */
const FACES = [
    [1, "", 0, 0],
    [5, "rotateY(180deg)", 0, 180],
    [4, "rotateY(90deg)", 0, -90],
    [6, "rotateY(-90deg)", 0, 90],
    [3, "rotateX(90deg)", -90, 0],
    [2, "rotateX(-90deg)", 90, 0],
];
const PIPS = {
    2: [[30, 30], [70, 70]],
    3: [[24, 76], [50, 50], [76, 24]],
    4: [[30, 30], [70, 30], [30, 70], [70, 70]],
    5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
    6: [[30, 23], [70, 23], [30, 50], [70, 50], [30, 77], [70, 77]],
};
const DOT = ([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="10" ry="10" fill="#32197a" stroke="#14063a" stroke-width="4"/><circle cx="${x - 3}" cy="${y - 3}" r="4" fill="#5b3bb0"/>`;
const STAR = '<path d="M50 14L61 36L86 40Q91 43 87 48L71 63L75 85Q74 91 68 89L50 78L29 89Q23 90 23 84L28 63L12 47Q9 41 16 39L39 35L46 15Q48 11 50 14Z" fill="#ffcb30" stroke="#14063a" stroke-width="4" stroke-linejoin="round"/><path d="M24 47L38 43" stroke="#fff3a8" stroke-width="7" stroke-linecap="round"/>';
export function mountStarDice(container) {
    const root = document.createElement("div");
    root.className = "sdice";
    root.setAttribute("aria-hidden", "true");
    const half = "calc(var(--s) / 2)";
    const faceSvg = (value) => value === 1 ? STAR : (PIPS[value] ?? []).map(DOT).join("");
    root.innerHTML = `
    <div class="sdice-glow"></div><div class="sdice-shadow"></div>
    <div class="sdice-lift"><div class="sdice-view"><div class="sdice-cube">
      ${FACES.map((f) => `<div class="core" style="transform:${f[1]} translateZ(calc(var(--s) * .47))"></div>`).join("")}
      ${FACES.map((f) => `<div class="f" style="transform:${f[1]} translateZ(${half})"><svg viewBox="0 0 100 100">${faceSvg(f[0])}</svg></div>`).join("")}
    </div></div></div>`;
    container.append(root);
    const $ = (name) => root.querySelector(".sdice-" + name);
    const cube = $("cube");
    const lift = $("lift");
    const shadow = $("shadow");
    const glow = $("glow");
    if (!cube || !lift || !shadow || !glow) {
        // На всякий случай: без разметки анимация не нужна.
        return { play: async (target) => Number(await target) || 1, destroy: () => root.remove() };
    }
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rx = 0;
    let ry = 0;
    let destroyed = false;
    const lerp = (a, b, t) => a + (b - a) * t;
    const tween = (ms, fn) => new Promise((resolve) => {
        const start = performance.now();
        const step = (now) => {
            if (destroyed) {
                resolve();
                return;
            }
            const t = Math.min(1, Math.max(0, (now - start) / ms));
            fn(t);
            if (t < 1)
                requestAnimationFrame(step);
            else
                resolve();
        };
        requestAnimationFrame(step);
    });
    const pose = (x = 0, y = 0, sx = 1, sy = 1, tilt = 0) => {
        lift.style.transform = `translate(calc(var(--s) * ${x}), calc(var(--s) * ${-y})) rotate(${tilt}deg) scale(${sx},${sy})`;
        shadow.style.transform = `scale(${Math.max(0.35, 1 - y * 0.5)})`;
    };
    const turn = (a, b) => {
        cube.style.transform = `rotateX(${a}deg) rotateY(${b}deg)`;
    };
    const sparks = (count) => {
        for (let i = 0; i < count; i++) {
            const p = document.createElement("i");
            p.className = "sdice-spark";
            if (i % 3 === 0)
                p.style.background = "#8b5cf6";
            root.append(p);
            const a = (i / count) * Math.PI * 2;
            const d = root.clientWidth * (0.28 + Math.random() * 0.2);
            p.animate([
                { transform: "scale(.3)", opacity: 1 },
                {
                    transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) rotate(220deg) scale(${0.5 + Math.random()})`,
                    opacity: 0,
                },
            ], { duration: 700 + Math.random() * 400, easing: "cubic-bezier(.15,.7,.3,1)", fill: "forwards" }).onfinish = () => p.remove();
        }
    };
    async function play(target) {
        const targetPromise = Promise.resolve(target).catch(() => -1);
        if (!calm) {
            // 1. короткий замах: присед и лёгкий наклон, без долгой тряски
            const windUp = tween(280, (t) => {
                const k = t * t;
                pose(0, 0, 1 + 0.06 * k, 1 - 0.1 * k, Math.sin(t * Math.PI) * 3 * k);
                glow.style.opacity = String(0.35 * k);
                glow.style.setProperty("scale", String(1.1 - 0.2 * k));
            });
            // ответ сервера обычно приходит быстрее замаха
            await Promise.all([windUp, targetPromise]);
        }
        const raw = await targetPromise;
        const face = FACES.find((f) => f[0] === raw) ?? FACES[Math.floor(Math.random() * FACES.length)];
        const [value, , tx, ty] = face;
        const goal = (from, to, spins) => from + spins * 360 + (((to - from) % 360) + 360) % 360;
        const endX = goal(rx, tx, calm ? 0 : 1);
        const endY = goal(ry, ty, calm ? 0 : 1);
        if (!calm) {
            const fromX = rx;
            const fromY = ry;
            // 2. чистый бросок: подъём, один оборот, посадка сразу нужной гранью
            await tween(830, (t) => {
                const e = 1 - Math.pow(1 - t, 2.2);
                pose(0, 4 * t * (1 - t) * 0.95, 1, 1);
                turn(lerp(fromX, endX, e), lerp(fromY, endY, e));
                glow.style.opacity = String(0.35 + 0.3 * e);
                glow.style.setProperty("scale", String(0.9 + 0.15 * (1 - t)));
            });
            // 3. мягкое приземление
            await tween(230, (t) => {
                const s = Math.sin(t * Math.PI);
                pose(0, s * 0.1, 1 + 0.05 * s, 1 - 0.05 * s);
                glow.style.opacity = String(0.6 + 0.15 * s);
            });
            // 4. короткое затухающее покачивание, грань не меняется
            await tween(360, (t) => {
                const decay = (1 - t) * (1 - t);
                pose(0, 0, 1, 1);
                turn(endX + Math.sin(t * Math.PI * 3) * 5 * decay, endY + Math.sin(t * Math.PI * 2) * 2.5 * decay);
                glow.style.opacity = String(0.55 + 0.25 * decay);
                glow.style.setProperty("scale", "1");
            });
        }
        rx = endX;
        ry = endY;
        pose();
        turn(rx, ry);
        glow.style.opacity = value === 1 ? "1" : "0.35";
        glow.style.setProperty("scale", "1");
        if (!calm) {
            sparks(value === 1 ? 18 : 8);
            await tween(220, (t) => {
                const w = Math.sin(t * Math.PI);
                pose(0, 0, 1 + 0.07 * w, 1 - 0.07 * w);
            });
        }
        return value;
    }
    pose();
    turn(0, 0);
    return {
        play,
        destroy() {
            destroyed = true;
            root.remove();
        },
    };
}
