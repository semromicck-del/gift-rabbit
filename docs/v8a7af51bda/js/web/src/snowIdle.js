/**
 * Сугробы на карточках растут, пока пользователь не двигает экран.
 * Любой ввод ставит рост на паузу; уже накопленный снег остаётся.
 */
const IDLE_DELAY_MS = 1600;
const GROW_TIME_MS = 12000;
const MAX_GROW = 5;
const MAX_GROW_TILE = 4;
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
    const markActivity = () => {
        lastActivity = Date.now();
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
