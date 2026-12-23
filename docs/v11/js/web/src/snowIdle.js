/**
 * Сугробы на карточках растут с нуля, пока пользователь не двигает экран.
 * Любой ввод сбрасывает накопление, и после паузы оно начинается заново.
 */
const IDLE_DELAY_MS = 1600;
const GROW_TIME_MS = 12000;
const MAX_GROW = 19;
const MAX_GROW_TILE = 15;
const TICK_MS = 180;
let started = false;
export function startSnowIdleGrowth() {
    if (started)
        return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
        return;
    started = true;
    let lastActivity = Date.now();
    let lastTick = Date.now();
    let grow = 0;
    let growTile = 0;
    const root = document.documentElement.style;
    const resetSnow = () => {
        if (grow === 0 && growTile === 0)
            return;
        grow = 0;
        growTile = 0;
        root.setProperty("--snow-cap-grow", "0px");
        root.setProperty("--snow-cap-grow-tile", "0px");
    };
    const markActivity = () => {
        lastActivity = Date.now();
        resetSnow();
    };
    const events = [
        "pointerdown",
        "pointermove",
        "touchstart",
        "touchmove",
        "wheel",
        "scroll",
        "keydown",
    ];
    for (const eventName of events) {
        window.addEventListener(eventName, markActivity, { capture: true, passive: true });
    }
    document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden")
            resetSnow();
        lastActivity = Date.now();
        lastTick = Date.now();
    });
    const tick = () => {
        const now = Date.now();
        const dt = Math.min(1000, Math.max(0, now - lastTick));
        lastTick = now;
        if (document.visibilityState === "hidden")
            return;
        if (now - lastActivity < IDLE_DELAY_MS)
            return;
        if (grow >= MAX_GROW && growTile >= MAX_GROW_TILE)
            return;
        const factor = dt / GROW_TIME_MS;
        grow = Math.min(MAX_GROW, grow + MAX_GROW * factor);
        growTile = Math.min(MAX_GROW_TILE, growTile + MAX_GROW_TILE * factor);
        root.setProperty("--snow-cap-grow", `${grow.toFixed(2)}px`);
        root.setProperty("--snow-cap-grow-tile", `${growTile.toFixed(2)}px`);
    };
    window.setInterval(tick, TICK_MS);
}
