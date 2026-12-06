/**
 * Крошечный DOM-хелпер вместо React.
 * Приложение маленькое, сборщик тут не нужен — tsc компилирует в статику.
 */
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
export function append(parent, children) {
    for (const child of children) {
        if (child === null || child === undefined || child === false)
            continue;
        parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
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
