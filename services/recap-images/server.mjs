import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { httpsOrigin } from "./origin.mjs";
import { cleanPng } from "./png.mjs";

const ttl = 300_000;
const maxFile = 10 * 1024 * 1024;
const maxStorage = 96 * 1024 * 1024;
const endpoint = "/v1/images";

function limit(perMinute) {
  let start = performance.now(), hits = 0;
  return () => {
    const now = performance.now();
    if (now - start >= 60_000) {
      start = now;
      hits = 0;
    }
    return ++hits <= perMinute;
  };
}

export function imageServer({ origin, allowed }) {
  const base = httpsOrigin(origin);
  const allow = new Set(allowed.map(httpsOrigin));
  if (!allow.size) throw new Error("Missing upload origins");
  const images = new Map();
  const upload = limit(60), read = limit(600);
  let bytes = 0, pending = 0;

  function remove(path) {
    const item = images.get(path);
    if (!item) return;
    clearTimeout(item.timer);
    bytes -= item.png.length;
    images.delete(path);
  }

  async function handle(req, res) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const fail = status => {
      if (!req.complete) res.setHeader("Connection", "close");
      res.writeHead(status).end();
    };
    if (req.url === endpoint) {
      res.setHeader("Vary", "Origin");
      const source = req.headers.origin;
      if (!allow.has(source)) return fail(403);
      res.setHeader("Access-Control-Allow-Origin", source);
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") return res.writeHead(204).end();
      if (req.method !== "POST") return fail(405);
      if (!upload() || pending >= 4) return fail(429);
      if (req.headers["content-type"]?.toLowerCase() !== "image/png" ||
          req.headers["content-encoding"]) return fail(415);
      if (Number(req.headers["content-length"]) > maxFile) return fail(413);
      pending++;
      try {
        const chunks = [];
        let size = 0;
        for await (const chunk of req.iterator({ destroyOnReturn: false })) {
          size += chunk.length;
          if (size > maxFile || chunks.length >= 4096) return fail(413);
          chunks.push(chunk);
        }
        const png = cleanPng(Buffer.concat(chunks));
        if (!png) return fail(400);
        if (images.size >= 256 || bytes + png.length > maxStorage) return fail(503);
        const path = endpoint + "/" + randomBytes(32).toString("hex") + ".png";
        const expiresAt = Date.now() + ttl;
        const timer = setTimeout(remove, ttl, path).unref();
        images.set(path, { png, expiresAt, timer });
        bytes += png.length;
        res.writeHead(201, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ url: base + path, expiresAt: new Date(expiresAt).toISOString() }));
      } finally {
        pending--;
      }
    }

    if (!/^\/v1\/images\/[a-f0-9]{64}\.png$/.test(req.url)) return fail(404);
    res.setHeader("Access-Control-Allow-Origin", "https://web.telegram.org");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD");
    if (req.method === "OPTIONS") return res.writeHead(204).end();
    if (!["GET", "HEAD"].includes(req.method)) return fail(405);
    const item = images.get(req.url);
    if (!item || Date.now() >= item.expiresAt) {
      remove(req.url);
      return fail(404);
    }
    if (!read()) return fail(429);
    res.writeHead(200, {
      "Content-Type": "image/png",
      "Content-Length": item.png.length,
      "Content-Disposition": 'attachment; filename="ogu-recap.png"',
    });
    res.end(req.method === "HEAD" ? undefined : item.png);
  }

  const server = createServer({ requestTimeout: 15_000, headersTimeout: 8000,
    connectionsCheckingInterval: 1000 }, (req, res) => {
    handle(req, res).catch(() => res.destroy());
  });
  server.maxConnections = 24;
  server.setTimeout(15_000, socket => socket.destroy());
  server.on("close", () => {
    for (const path of images.keys()) remove(path);
  });
  return server;
}

if (import.meta.main) {
  imageServer({
    origin: process.env.RECAP_IMAGE_ORIGIN,
    allowed: (process.env.RECAP_UPLOAD_ORIGINS ?? "").split(",").map(s => s.trim()),
  }).listen(Number(process.env.PORT ?? 8787), "127.0.0.1");
}
