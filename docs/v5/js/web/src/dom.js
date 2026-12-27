/**
 * Крошечный DOM-хелпер вместо React.
 * Приложение маленькое, сборщик тут не нужен — tsc компилирует в статику.
 */
const SNOW_CAP_PATHS = [
    "M2 17C2 7 8 3 16 3c6 0 9 2 13 4 4 2 8 1 12-1 5-3 10-3 15-1 4 2 8 2 12 0 5-2 10-2 15 0 4 2 9 2 13 0J96 24H2Z",
    "M2 18C2 8 7 4 14 4c5 0 8 2 12 3 4 2 7 1 11-1 4-2 8-2 12 0 4 2 7 2 11 0 4-2 9-2 13 0 5 2 11 1 17-1v19H2Z",
    "M2 19C2 9 8 5 16 5c6 0 9 2 12 3 4 1 7 1 10-1 4-2 8-2 12 0 4 2 8 2 12-1 4-2 9-2 14 0 4 2 10 1 14-1v19H2Z",
    "M2 17C2 8 7 3 15 3c5 0 8 1 12 3 5 3 9 2 13 0 4-2 8-2 12 0 5 2 10 2 15 0 5-2 10-2 15 1 4 2 9 2 12 0J96 24H2Z",
    "M2 20C2 10 7 6 14 6c5 0 8 1 12 2 4 2 8 2 12 0 4-2 9-2 13 0 4 2 8 2 12-1 4-2 8-2 12 0 4 2 8 2 12-1 3-1 7-1 11 0v18H2Z",
];
export function snowCap(variant = 0) {
    const path = SNOW_CAP_PATHS[variant % SNOW_CAP_PATHS.length];
    return el("span", {
        class: `snow-cap snow-cap--${variant % SNOW_CAP_PATHS.length}`,
        "aria-hidden": "true",
        html: `<svg viewBox="0 0 100 24" preserveAspectRatio="none" focusable="false"><path d="${path}" fill="currentColor"/></svg>`,
    });
}
export function snowCapDrip(variant = 0) {
    return el("span", {
        class: `snow-cap__drip snow-cap__drip--${variant % 3}`,
        "aria-hidden": "true",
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
