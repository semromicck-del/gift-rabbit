/**
 * Интерактивный инструктор Plinko.
 *
 * Пять уровней: от треугольника в 3 ряда до полной математики на 16 рядах.
 * На каждом уровне — демонстрация шарика, таблица вероятностей, множители
 * и тест из трёх вопросов. Переход дальше — только после теста.
 */
import { el, clear } from "./dom.js";
import { haptic } from "./telegram.js";
import { multipliers as plinkoMultipliers } from "../../bot/src/games/plinko.js";
const SVG_NS = "http://www.w3.org/2000/svg";
const LEVELS = [
    {
        rows: 3,
        name: "Новичок",
        subtitle: "3 ряда · 12 пинов · 4 ячейки",
        paragraphs: [
            "Шарик падает сверху. На каждом пине он отклоняется влево или вправо — с равным шансом.",
            "За три ряда шарик сделает три решения, поэтому внизу четыре возможные ячейки.",
            "Всего путей 2³ = 8, но в крайние ячейки ведёт по одному пути, а в средние — по три.",
        ],
        multipliers: [1.8, 0.6, 0.6, 1.8],
        quiz: [
            {
                text: "Сколько решений принимает шарик за 3 ряда?",
                options: ["Одно", "Три", "Восемь"],
                correct: 1,
                explain: "На каждом ряду одно решение: влево или вправо. Рядов три — решений три.",
            },
            {
                text: "Какая ячейка выпадает чаще?",
                options: ["Крайняя", "Средняя", "Все одинаково"],
                correct: 1,
                explain: "В среднюю ведут три пути из восьми, в крайнюю — только один.",
            },
            {
                text: "Влияет ли прошлое падение на следующее?",
                options: ["Да, если был край", "Нет, броски независимы", "Только после серии"],
                correct: 1,
                explain: "Каждый бросок независим: у шарика каждый раз новые 50/50.",
            },
        ],
    },
    {
        rows: 5,
        name: "Начинающий",
        subtitle: "5 рядов · 25 пинов · 6 ячеек",
        paragraphs: [
            "Пять решений дают 2⁵ = 32 возможных пути.",
            "Пути складываются в ячейки: в средние ведёт много путей, в крайние — по одному.",
            "Поэтому шарик чаще падает в центр, а крайние ячейки редкие — за них и платят больше.",
        ],
        multipliers: [3, 1.2, 0.6, 0.6, 1.2, 3],
        quiz: [
            {
                text: "Сколько всего путей у шарика при 5 рядах?",
                options: ["10", "25", "32"],
                correct: 2,
                explain: "Каждый ряд удваивает число путей: 2⁵ = 32.",
            },
            {
                text: "Почему крайняя ячейка платит больше?",
                options: ["Она ближе к шарику", "В неё ведёт меньше путей", "Она больше по размеру"],
                correct: 1,
                explain: "Редкий исход — больший множитель. Иначе игра была бы в плюс игроку.",
            },
            {
                text: "Что означает множитель 0.6?",
                options: [
                    "Вернётся 60% ставки",
                    "Выигрыш 0.6 GRAM",
                    "Шанс 60%",
                ],
                correct: 0,
                explain: "Множитель умножается на ставку. 0.6 при ставке 10 — возврат 6.",
            },
        ],
    },
    {
        rows: 8,
        name: "Средний",
        subtitle: "8 рядов · 52 пина · 9 ячеек",
        paragraphs: [
            "Теперь 2⁸ = 256 путей. Распределение становится заметно «горбатым»: центр частый, края редкие.",
            "Вероятность ячейки — это число путей, ведущих в неё, делённое на 256.",
            "Крайние лунки выпадают примерно раз в 256 бросков, зато платят почти в 20 раз больше ставки.",
        ],
        multipliers: plinkoMultipliers(8),
        quiz: [
            {
                text: "Вероятность крайней ячейки при 8 рядах?",
                options: ["1 из 8", "1 из 128", "1 из 256"],
                correct: 2,
                explain: "В крайнюю ведёт единственный путь из 256.",
            },
            {
                text: "Центральная ячейка платит 1.1×. Что это значит?",
                options: ["Небольшая прибыль 10%", "Возврат ставки", "Шанс 1.1%"],
                correct: 0,
                explain: "1.1× — это возврат ставки плюс 10% сверху. Прибыль есть, но маленькая и частая.",
            },
            {
                text: "Сумма вероятностей всех ячеек равна…",
                options: ["1", "100", "Зависит от ставки"],
                correct: 0,
                explain: "Шарик обязан куда-то попасть, поэтому сумма всех вероятностей — ровно единица.",
            },
        ],
    },
    {
        rows: 12,
        name: "Продвинутый",
        subtitle: "12 рядов · 102 пина · 13 ячеек",
        paragraphs: [
            "2¹² = 4096 путей. Вероятность ячейки считается по формуле P(k) = C(12,k) / 4096.",
            "Здесь C(n,k) — число сочетаний: сколько способов выбрать k отклонений вправо из n рядов.",
            "Порядок отклонений не важен, важно только их количество — поэтому пути «складываются» в одну ячейку.",
        ],
        multipliers: plinkoMultipliers(12),
        quiz: [
            {
                text: "Что означает C(12,5)?",
                options: [
                    "Сколько путей приводят к 5 отклонениям вправо",
                    "Вероятность выигрыша",
                    "Размер множителя",
                ],
                correct: 0,
                explain: "C(n,k) — число способов выбрать k правых отклонений среди n рядов.",
            },
            {
                text: "Вероятность центральной ячейки при 12 рядах?",
                options: ["Около 22.6%", "50%", "1 из 4096"],
                correct: 0,
                explain: "C(12,6)/4096 = 924/4096 ≈ 22.6% — самый частый исход.",
            },
            {
                text: "Сколько всего путей при 12 рядах?",
                options: ["144", "1024", "4096"],
                correct: 2,
                explain: "2¹² = 4096.",
            },
        ],
    },
    {
        rows: 16,
        name: "Эксперт",
        subtitle: "16 рядов · 168 пинов · 17 ячеек",
        paragraphs: [
            "Максимум: 2¹⁶ = 65 536 путей. Вероятности считаются биномиальным распределением.",
            "Матожидание выплаты = сумма (вероятность × множитель). У этой таблицы оно равно 0.95.",
            "Значит на длинной дистанции возвращается 95% ставок, а 5% — преимущество заведения. Именно поэтому редкие ячейки платят так много: они компенсируют частые, но дешёвые.",
        ],
        multipliers: [61, 24.4, 12.8, 6.6, 3.8, 1.8, 0.6, 0.4, 0.2, 0.4, 0.6, 1.8, 3.8, 6.6, 12.8, 24.4, 61],
        note: "Это модель для объяснения. В реальной игре генератор случайных чисел другой, но распределение такое же.",
        quiz: [
            {
                text: "Сколько путей при 16 рядах?",
                options: ["4096", "65 536", "168"],
                correct: 1,
                explain: "2¹⁶ = 65 536. 168 — это число пинов, а не путей.",
            },
            {
                text: "RTP 95% означает…",
                options: [
                    "Каждый пятый бросок выигрышный",
                    "На дистанции вернётся 95% ставок",
                    "Шанс победы 95%",
                ],
                correct: 1,
                explain: "RTP считается на длинной дистанции, а не на одном броске.",
            },
            {
                text: "Матожидание выплаты — это…",
                options: [
                    "Сумма (вероятность × множитель)",
                    "Средний множитель",
                    "Максимальный выигрыш",
                ],
                correct: 0,
                explain: "Каждый исход взвешивается своей вероятностью, результаты складываются.",
            },
        ],
    },
];
// ---------- математика ----------
function combinations(n, k) {
    let result = 1;
    for (let i = 1; i <= k; i++)
        result = (result * (n - k + i)) / i;
    return result;
}
function probabilities(rows) {
    const total = 2 ** rows;
    return Array.from({ length: rows + 1 }, (_, k) => combinations(rows, k) / total);
}
function expectedValue(level) {
    return probabilities(level.rows).reduce((sum, p, i) => sum + p * level.multipliers[i], 0);
}
function pinsTotal(rows) {
    // как на реальной доске: в первом ряду 3 пина, дальше на один больше
    let sum = 0;
    for (let i = 0; i < rows; i++)
        sum += i + 3;
    return sum;
}
// ---------- состояние ----------
const STORAGE_KEY = "gift-rabbit-plinko-tutorial";
function loadProgress() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw)
            return { done: [] };
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed.done) ? parsed : { done: [] };
    }
    catch {
        return { done: [] };
    }
}
function saveProgress(progress) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    }
    catch {
        /* приватный режим — просто не сохраняем */
    }
}
// ---------- отрисовка ----------
function svg(tag, attrs) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs))
        node.setAttribute(k, String(v));
    return node;
}
function buildBoard(level, onReady) {
    const width = 360;
    const rows = level.rows;
    const slots = rows + 1;
    const step = width / slots;
    const top = 24;
    const gap = rows > 10 ? 20 : 26;
    const slotH = 22;
    const slotsY = top + rows * gap + 14;
    const height = slotsY + slotH + 8;
    const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "tut__svg" });
    for (let i = 0; i < rows; i++) {
        const y = top + (i + 1) * gap;
        const count = i + 3; // первый ряд — 3 пина, как на реальной доске
        for (let j = 0; j < count; j++) {
            const x = width / 2 + (j - (count - 1) / 2) * step;
            root.append(svg("circle", { cx: x, cy: y, r: 3, fill: "#c9d3e2", opacity: 0.85 }));
        }
    }
    const rectW = Math.max(step - 4, 10);
    const fontSize = Math.min(11, Math.max(7, (step - 5) * 0.45));
    level.multipliers.forEach((value, index) => {
        const x = width / 2 + (index - (slots - 1) / 2) * step;
        const color = value >= 10 ? "#f4c81a" : value >= 3 ? "#d13b3b" : value >= 1 ? "#7c3aed" : "#2a2f3a";
        const text = value >= 10 ? "#1a1400" : "#ffffff";
        root.append(svg("rect", {
            x: x - rectW / 2,
            y: slotsY,
            width: rectW,
            height: slotH,
            rx: 5,
            fill: color,
            "data-slot": index,
        }), svg("text", {
            x,
            y: slotsY + slotH / 2 + 0.5,
            "text-anchor": "middle",
            "dominant-baseline": "middle",
            fill: text,
            "font-size": fontSize,
            "font-weight": 700,
        }));
    });
    const ball = svg("g", { class: "tut__ball" });
    ball.append(svg("circle", { cx: 0, cy: 0, r: 6, fill: "#ffd45e" }));
    ball.style.transform = `translate(${width / 2}px, ${top / 2}px)`;
    root.append(ball);
    const host = el("div", { class: "tut__board" });
    host.append(root);
    onReady(ball, { width, top, gap, rows, slots });
    return host;
}
async function dropBall(ball, geo, onSlot) {
    const step = geo.width / geo.slots;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    ball.style.transform = `translate(${geo.width / 2}px, ${geo.top / 2}px)`;
    await sleep(40);
    let rights = 0;
    for (let i = 1; i <= geo.rows; i++) {
        const right = Math.random() < 0.5;
        if (right)
            rights += 1;
        const lefts = i - rights;
        const x = geo.width / 2 + (rights - lefts) * (step / 2);
        ball.style.transform = `translate(${x}px, ${geo.top + i * geo.gap}px)`;
        await sleep(110);
    }
    const slot = rights;
    const x = geo.width / 2 + (slot - (geo.slots - 1) / 2) * step;
    ball.style.transform = `translate(${x}px, ${geo.top + geo.rows * geo.gap + 14 + 11}px)`;
    await sleep(160);
    onSlot(slot);
}
// ---------- экран ----------
export function openTutorial() {
    const progress = loadProgress();
    let levelIndex = Math.min(progress.done.length, LEVELS.length - 1);
    let quizStep = 0;
    let quizCorrect = 0;
    const overlay = el("div", { class: "tut" });
    const body = el("div", { class: "tut__body" });
    const close = el("button", { class: "tut__close", onClick: () => overlay.remove() }, "✕");
    const head = el("div", { class: "tut__head" }, close, el("div", { class: "tut__title", id: "tut-title" }));
    overlay.append(head, body);
    document.body.append(overlay);
    function renderLearn() {
        const level = LEVELS[levelIndex];
        clear(body);
        const title = overlay.querySelector("#tut-title");
        if (title)
            title.textContent = `Уровень ${levelIndex + 1} · ${level.name}`;
        let ball = null;
        let geo = null;
        const resultChip = el("div", { class: "tut__result" }, "Нажмите «Запустить», чтобы посмотреть падение");
        const board = buildBoard(level, (b, g) => {
            ball = b;
            geo = g;
        });
        const drop = el("button", {
            class: "btn btn--primary",
            onClick: async () => {
                if (!ball || !geo)
                    return;
                haptic("light");
                await dropBall(ball, geo, (slot) => {
                    resultChip.textContent = `Шарик попал в ячейку ${slot + 1} из ${level.rows + 1} · множитель ×${level.multipliers[slot]}`;
                    haptic("success");
                });
            },
        }, "Запустить шарик");
        const probs = probabilities(level.rows);
        const ev = expectedValue(level);
        const probRows = probs.map((p, i) => el("div", { class: "tut__prob-row" }, el("span", {}, `Ячейка ${i + 1}`), el("span", { class: "tut__prob-pct" }, `${(p * 100).toFixed(2)}%`), el("span", { class: "tut__prob-mult" }, `×${level.multipliers[i]}`)));
        const nodes = [
            el("div", { class: "tut__subtitle" }, level.subtitle),
            ...level.paragraphs.map((text) => el("p", { class: "tut__text" }, text)),
            board,
            drop,
            resultChip,
            el("div", { class: "tut__stats" }, el("div", {}, `Путей: ${2 ** level.rows}`), el("div", {}, `Пинов: ${pinsTotal(level.rows)}`), el("div", {}, `Матожидание: ${ev.toFixed(3)}`)),
            el("div", { class: "field-label" }, "Вероятности и множители"),
            el("div", { class: "tut__prob" }, ...probRows),
            level.note ? el("p", { class: "tut__note" }, level.note) : null,
            el("button", {
                class: "btn btn--primary",
                onClick: () => {
                    quizStep = 0;
                    quizCorrect = 0;
                    renderQuiz();
                },
            }, "Пройти тест"),
        ];
        for (const node of nodes)
            if (node)
                body.append(node);
    }
    function renderQuiz() {
        const level = LEVELS[levelIndex];
        clear(body);
        const title = overlay.querySelector("#tut-title");
        if (title)
            title.textContent = `Тест · ${level.name}`;
        if (quizStep >= level.quiz.length) {
            const passed = quizCorrect >= level.quiz.length;
            body.append(el("div", { class: `tut__verdict${passed ? " is-ok" : " is-fail"}` }, passed ? "Уровень пройден" : "Нужно повторить"), el("p", { class: "tut__text" }, `Правильных ответов: ${quizCorrect} из ${level.quiz.length}.`), passed
                ? el("button", {
                    class: "btn btn--primary",
                    onClick: () => {
                        if (!progress.done.includes(levelIndex)) {
                            progress.done.push(levelIndex);
                            saveProgress(progress);
                        }
                        if (levelIndex < LEVELS.length - 1) {
                            levelIndex += 1;
                            renderLearn();
                        }
                        else {
                            overlay.remove();
                        }
                    },
                }, levelIndex < LEVELS.length - 1 ? "Следующий уровень" : "Готово")
                : el("button", {
                    class: "btn btn--primary",
                    onClick: () => {
                        quizStep = 0;
                        quizCorrect = 0;
                        renderQuiz();
                    },
                }, "Пройти заново"), el("button", {
                class: "btn btn--ghost",
                onClick: () => {
                    renderLearn();
                },
            }, "Вернуться к объяснению"));
            return;
        }
        const question = level.quiz[quizStep];
        let answered = false;
        const options = question.options.map((option, index) => el("button", {
            class: "tut__option",
            onClick: () => {
                if (answered)
                    return;
                answered = true;
                const correct = index === question.correct;
                if (correct)
                    quizCorrect += 1;
                haptic(correct ? "success" : "error");
                options.forEach((node, i) => {
                    node.classList.toggle("is-right", i === question.correct);
                    node.classList.toggle("is-wrong", i === index && !correct);
                });
                const feedback = el("div", { class: `tut__feedback${correct ? " is-ok" : " is-fail"}` }, (correct ? "Верно. " : "Не совсем. ") + question.explain);
                const next = el("button", {
                    class: "btn btn--primary",
                    onClick: () => {
                        quizStep += 1;
                        renderQuiz();
                    },
                }, quizStep + 1 < level.quiz.length ? "Дальше" : "Результат");
                body.append(feedback, next);
                next.scrollIntoView({ block: "nearest" });
            },
        }, option));
        body.append(el("div", { class: "tut__progress" }, `${quizStep + 1} / ${level.quiz.length}`), el("p", { class: "tut__question" }, question.text), el("div", { class: "tut__options" }, ...options));
    }
    renderLearn();
}
