/**
 * Один процесс: API мини-аппа + статика + Telegram-бот.
 * Состояние сохраняется в файл и переживает перезапуск.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { GameService } from "./dist/telegram/service.js";
import { FileStore } from "./dist/persist/store.js";
import { handleApi, invalidateNftGiftsCache } from "./dist/api/routes.js";
import { syncPendingNftSales } from "./dist/telegram/nftSellSync.js";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const ROOT = join(HERE, "docs");
const PORT = Number(process.env.PORT ?? 3123);
const DATA_DIR = process.env.DATA_DIR ?? join(HERE, "data");
const DATA_FILE = resolve(process.env.DATA_FILE ?? join(DATA_DIR, "state.json"));
const STARS_PER_TON_RAW = Number(process.env.STARS_PER_TON ?? 200);
const STARS_PER_TON =
  Number.isFinite(STARS_PER_TON_RAW) && STARS_PER_TON_RAW > 0 ? STARS_PER_TON_RAW : 200;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

// --- состояние -------------------------------------------------------------

const store = new FileStore(DATA_FILE);
const restored = store.load();
const service = restored ?? new GameService();
console.log(restored ? `Состояние загружено: ${DATA_FILE}` : "Состояние новое");

const restocked = service.ensureStock();
if (restocked > 0) {
  store.save(service);
  console.log(`Склад пополнен: +${restocked} предметов`);
}

let saveTimer = null;
function persist() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    store.save(service);
  }, 500);
}

process.on("SIGTERM", () => {
  store.save(service);
  process.exit(0);
});
process.on("SIGINT", () => {
  store.save(service);
  process.exit(0);
});

// --- сервер ----------------------------------------------------------------

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");

  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    return;
  }

  const handled = await handleApi(req, res, {
    service,
    botToken: process.env.BOT_TOKEN ?? "",
    telegramApiRoot: process.env.TELEGRAM_API_ROOT,
    allowDev: process.env.ALLOW_DEV === "1",
    persist,
    giftsniperKey: (process.env.GIFTSNIPER_API_KEY ?? "").trim(),
    starsPerTon: STARS_PER_TON,
  });
  if (handled) return;

  const requested = (url.pathname === "/" ? "/index.html" : url.pathname).replace(/^\/v\d+(?=\/)/, "");
  const resolved = normalize(join(ROOT, decodeURIComponent(requested)));
  if (!resolved.startsWith(ROOT + sep) && resolved !== ROOT) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  try {
    const info = await stat(resolved);
    if (info.isDirectory()) {
      res.writeHead(302, { location: `${url.pathname.replace(/\/?$/, "/")}index.html` }).end();
      return;
    }
    const body = await readFile(resolved);
    const type = MIME[extname(resolved)] ?? "application/octet-stream";
    const compressible = /^(text\/|application\/(json|javascript))/.test(type);
    const acceptsGzip = String(req.headers["accept-encoding"] ?? "").includes("gzip");

    // Скрипты и стили не кэшируем: иначе после деплоя Telegram показывает старую версию.
    const cache = /\.(js|css|html)$/.test(resolved) ? "no-cache" : "public, max-age=86400";

    if (compressible && acceptsGzip && body.length > 1024) {
      res.writeHead(200, { "content-type": type, "content-encoding": "gzip", "cache-control": cache });
      res.end(gzipSync(body));
      return;
    }

    res.writeHead(200, { "content-type": type, "cache-control": cache });
    res.end(body);
  } catch {
    try {
      const html = await readFile(join(ROOT, "index.html"));
      res.writeHead(200, { "content-type": MIME[".html"], "cache-control": "no-cache" }).end(html);
    } catch {
      res.writeHead(404).end("Not found");
    }
  }
});

server.listen(PORT, () => {
  console.log(`Мини-апп: http://localhost:${PORT}`);
});

// Раз в секунду закрываем раунды котла, если время вышло.
setInterval(() => {
  try {
    if (service.settlePotIfDue()) {
      persist();
      console.log("Котёл разыгран");
    }
  } catch (error) {
    console.error("Котёл:", error instanceof Error ? error.message : error);
  }
}, 1000);

// --- бот -------------------------------------------------------------------

if (process.env.BOT_TOKEN) {
  const { createBot } = await import("./dist/telegram/bot.js");
  const { bot } = createBot(process.env.BOT_TOKEN, process.env.TELEGRAM_API_ROOT, service, { persist });

  // 409 Conflict случается, когда параллельно работает второй поллер
  // (передеплой, старая копия, чужой диагностический запрос). Это не повод
  // падать — ждём и пробуем снова.
  const startWithRetry = async () => {
    for (;;) {
      try {
        await bot.start({
          onStart: (me) => console.log(`Бот @${me.username} слушает апдейты`),
        });
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error("Бот упал:", message.slice(0, 120));
        console.error("Перезапуск через 5 секунд…");
        await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    }
  };

  void startWithRetry();

  // Фоновая сверка выкупов: пользователь мог закрыть мини-апп после перевода подарка.
  let nftSyncBusy = false;
  setInterval(async () => {
    if (nftSyncBusy) return;
    nftSyncBusy = true;
    try {
      const result = await syncPendingNftSales({
        service,
        botToken: process.env.BOT_TOKEN ?? "",
        apiRoot: process.env.TELEGRAM_API_ROOT,
      });
      if (result.completed.length > 0) {
        persist();
        for (const order of result.completed) {
          invalidateNftGiftsCache(order.telegramId);
          console.log(`NFT-выкуп: ${order.giftName} → ${order.telegramId}, +${order.payoutStars} ⭐`);
          try {
            await bot.api.sendMessage(
              order.telegramId,
              `Подарок ${order.title} продан. Начислено ${order.payoutStars} ⭐.`,
            );
          } catch {
            // Пользователь мог не запускать бота — мини-апп всё равно покажет баланс.
          }
        }
      }
    } catch (error) {
      console.error("NFT-выкуп:", error instanceof Error ? error.message : error);
    } finally {
      nftSyncBusy = false;
    }
  }, 10_000);
} else {
  console.log("BOT_TOKEN не задан — работает только статика и API");
}
