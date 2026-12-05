/**
 * Один процесс: статика мини-аппа + Telegram-бот.
 * Локально: npm start -> http://localhost:3123
 * На хостинге: PORT подставляет платформа.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("./docs", import.meta.url));
const PORT = Number(process.env.PORT ?? 3123);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
};

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const requested = url.pathname === "/" ? "/index.html" : url.pathname;

  if (requested === "/health") {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
    return;
  }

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

    if (compressible && acceptsGzip && body.length > 1024) {
      const packed = gzipSync(body);
      res.writeHead(200, {
        "content-type": type,
        "content-encoding": "gzip",
        "cache-control": resolved.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
      });
      res.end(packed);
      return;
    }

    res.writeHead(200, {
      "content-type": type,
      "cache-control": resolved.endsWith("index.html") ? "no-cache" : "public, max-age=3600",
    });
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

// Бот поднимаем, только если есть токен — чтобы статика работала и без него.
if (process.env.BOT_TOKEN) {
  const { createBot } = await import("./dist/telegram/bot.js");
  const { bot } = createBot(process.env.BOT_TOKEN, process.env.TELEGRAM_API_ROOT);
  bot.start({
    onStart: (me) => console.log(`Бот @${me.username} слушает апдейты`),
  });
} else {
  console.log("BOT_TOKEN не задан — работает только статика");
}
