/**
 * Крошечный DOM-хелпер вместо React.
 * Приложение маленькое, сборщик тут не нужен — tsc компилирует в статику.
 */
const SNOW_CAP_PATHS = [
    // Ровные мягкие сугробы.
    "M0 22C2 13 8 8 16 8c7 0 10 2 15 2 7 0 10-3 18-3 7 0 10 3 17 3 6 0 10-2 16-2 6 0 10 2 18 2V24H0Z",
    // Низкая шапка с большой волной справа.
    "M0 22C1 15 5 10 12 10c6 0 10 2 16 2 9 0 14-5 24-5 8 0 12 2 20 2 10 0 16-4 28-4V24H0Z",
    // Два высоких холма.
    "M0 22C0 11 7 5 18 5c8 0 12 3 17 6 5 3 12 3 18 0 7-4 12-6 21-6 7 0 12 2 16 5 4 3 9 4 10 12H0Z",
    // Неровный снег с впадиной посередине.
    "M0 22C3 13 9 9 17 9c5 0 9 2 14 4 4 2 8 2 12 0 6-3 11-6 20-6 9 0 14 3 19 7 4 3 10 4 18 8H0Z",
    // Снег с «кепкой» слева и пологой шапкой.
    "M0 22C1 15 4 10 11 10c5 0 8 2 13 2 7 0 10-4 20-4 8 0 12 2 18 2 8 0 12-3 20-3 8 0 13 3 18 6 3 2 2 6 0 9H0Z",
];
export function snowCap(variant = 0) {
    const path = SNOW_CAP_PATHS[variant % SNOW_CAP_PATHS.length];
    return el("span", {
        class: `snow-cap snow-cap--${variant % SNOW_CAP_PATHS.length}`,
        "aria-hidden": "true",
        html: `<svg viewBox="0 0 100 24" preserveAspectRatio="none" focusable="false"><path d="${path}" fill="currentColor"/></svg>`,
    });
}
export function el(tag, props, ...children) {
    const node = document.createElement(tag);
    if (props) {
        for (const [key, value] of Object.entries(props)) {
            if (value === null || value === undefined || value === false)
                continue;
            if (key === "class")
                node.className = String(value);
            else if (key === "html")
                node.innerHTML = String(value);
            else if (key === "style" && typeof value === "object")
                Object.assign(node.style, value);
            else if (key.startsWith("on") && typeof value === "function") {
                node.addEventListener(key.slice(2).toLowerCase(), value);
            }
            else
                node.setAttribute(key, String(value));
        }
    }
    append(node, children);
    return node;
}
const STAR_EMOJI = "⭐";
function starIcon() {
    const wrapper = document.createElement("span");
    wrapper.className = "star-inline";
    wrapper.setAttribute("role", "img");
    wrapper.setAttribute("aria-label", "звёзды");
    const image = document.createElement("img");
    image.src = "./star.webp";
    image.alt = "";
    image.draggable = false;
    wrapper.append(image);
    return wrapper;
}
export function append(parent, children) {
    for (const child of children) {
        if (child === null || child === undefined || child === false)
            continue;
        if (child instanceof Node) {
            parent.append(child);
            continue;
        }
        const text = String(child);
        if (!text.includes(STAR_EMOJI)) {
            parent.append(document.createTextNode(text));
            continue;
        }
        const parts = text.split(STAR_EMOJI);
        parts.forEach((part, index) => {
            if (part)
                parent.append(document.createTextNode(part));
            if (index < parts.length - 1)
                parent.append(starIcon());
        });
    }
}
export function clear(node) {
    while (node.firstChild)
        node.removeChild(node.firstChild);
}
export function mount(parent, ...children) {
    clear(parent);
    append(parent, children);
}
export function qs(selector) {
    const node = document.querySelector(selector);
    if (!node)
        throw new Error(`Не найден элемент: ${selector}`);
    return node;
}
