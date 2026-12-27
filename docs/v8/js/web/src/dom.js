/**
 * Крошечный DOM-хелпер вместо React.
 * Приложение маленькое, сборщик тут не нужен — tsc компилирует в статику.
 */
const SNOW_CAP_PATHS = [
    // Ровная шапка вдоль верхней границы, с мягкими подтёками вниз.
    "M0 0H100V9C97 13 94 13 91 9C88 15 84 17 80 11C77 19 72 22 68 14C64 19 60 19 57 13C53 17 49 17 46 11C42 15 39 15 36 10C32 15 28 16 24 10C20 16 16 16 13 11C10 17 7 17 4 11C2 12 0 12 0 9Z",
    // Большой подтёк справа и маленькая капля слева.
    "M0 0H100V10C97 16 94 20 90 18C87 15 85 11 82 8C78 12 75 12 72 9C68 13 64 13 61 8C58 11 55 11 53 9C50 14 46 14 44 9C41 11 38 11 36 8C33 11 30 11 28 8C25 11 22 11 20 8C17 11 14 11 12 8C9 12 5 16 2 15C1 10 0 6 0 6Z",
    // Два подтёка и капля в середине.
    "M0 0H100V8C97 12 94 12 91 8C88 11 85 11 83 8C80 12 77 16 74 14C72 12 70 10 68 8C65 11 62 11 60 9C56 14 52 18 48 16C45 14 43 11 41 9C38 12 35 12 33 9C30 12 27 12 25 9C22 12 19 12 17 8C14 13 10 15 7 12C5 10 2 10 0 8Z",
    // Высокая капля по центру, все остальное почти ровно.
    "M0 0H100V7C97 10 94 10 91 7C88 10 85 10 82 7C79 10 76 10 74 7C71 10 68 10 66 8C63 12 61 18 57 19C54 19 52 14 50 9C48 14 45 18 43 16C40 14 38 10 36 8C33 10 30 10 27 7C24 10 21 10 18 7C15 10 12 10 9 7C7 10 3 10 0 7Z",
    // Шапка с маленькими сосульками и большой каплей слева.
    "M0 0H100V8C97 12 94 12 92 8C89 12 86 16 83 14C80 12 78 9 76 8C73 11 70 11 68 8C65 11 62 11 60 8C57 11 54 11 52 8C49 11 46 11 44 8C41 11 38 11 36 8C33 12 30 12 28 9C25 12 22 12 20 8C17 13 14 17 11 15C8 13 6 10 4 9C2 10 0 10 0 8Z",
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
