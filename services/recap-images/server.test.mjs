import assert from "node:assert/strict";
import { request } from "node:http";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";
import { imageServer } from "./server.mjs";
import { httpsOrigin } from "./origin.mjs";
import { cleanPng } from "./png.mjs";

const origin = "https://images.example.org", app = "https://app.example.org";
function chunk(name, body = Buffer.alloc(0)) {
  const part = Buffer.alloc(body.length + 12);
  part.writeUInt32BE(body.length);
  part.write(name, 4);
  body.copy(part, 8);
  part.writeUInt32BE(crc32(part.subarray(4, -4)), part.length - 4);
  return part;
}
function fixture(width = 1080, pixels = Buffer.alloc(4321 * 1920), extra = Buffer.alloc(0)) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(1920, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header),
    extra, chunk("IDAT", deflateSync(pixels)), chunk("IEND")]);
}
const png = fixture();

test("origin must be a single HTTPS authority", () => {
  assert.equal(httpsOrigin("https://IMG.test:8443/"), "https://img.test:8443");
  for (const bad of ["http://img.test", "https://a@b", origin + "/x", origin + "?",
    origin + "#", origin + "; script-src *", origin + "\n", "https://*.test", ""]) {
    assert.throws(() => httpsOrigin(bad));
  }
});

test("reject malformed streams, wrong dimensions and CRC, strip metadata", () => {
  const damaged = Buffer.from(png);
  damaged[30] ^= 1;
  for (const invalid of [damaged, png.subarray(0, -1), fixture(1081), fixture(1080, Buffer.alloc(1)),
    fixture(1080, Buffer.alloc(4321 * 1920 + 1)), fixture(1080, Buffer.alloc(4321 * 1920, 5))]) {
    assert.equal(cleanPng(invalid), null);
  }
  assert.deepEqual(cleanPng(fixture(1080, undefined, chunk("tEXt", Buffer.from("key\0abc")))), png);
});

async function setup(t) {
  const server = imageServer({ origin, allowed: [app] });
  await new Promise((resolve, reject) => server.once("error", reject).listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  const base = "http://127.0.0.1:" + server.address().port;
  const post = (body, source = app, mime = "image/png") => fetch(base + "/v1/images", {
    method: "POST", headers: { Origin: source, "Content-Type": mime }, body,
  });
  return { base, post };
}

test("CORS, raw upload, Telegram HEAD and GET, expiry even before timer callback", async t => {
  const { base, post } = await setup(t);
  const preflight = await fetch(base + "/v1/images", { method: "OPTIONS", headers: { Origin: app } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), app);
  assert.equal((await post(png, "https://other.example")).status, 403);
  assert.equal((await post(png, app, "text/plain")).status, 415);
  // The server rejects the declared size before reading a body. Do not race
  // its Connection: close response by continuing to write a large upload.
  const status = await new Promise((resolve, reject) => {
    const req = request(base + "/v1/images", {
      method: "POST", agent: false,
      headers: { Origin: app, "Content-Type": "image/png", "Content-Length": 10 * 1024 * 1024 + 1 },
    }, res => {
      res.on("error", reject);
      res.on("end", () => resolve(res.statusCode));
      res.resume();
    });
    req.on("error", reject);
    req.setTimeout(5000, () => req.destroy(new Error("Missing early response")));
    req.flushHeaders();
  });
  assert.equal(status, 413);
  assert.equal((await post(Buffer.alloc(1))).status, 400);
  const now = Date.now();
  t.mock.method(Date, "now", () => now);
  const response = await post(png);
  assert.equal(response.status, 201);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const { url, expiresAt } = await response.json();
  assert.equal(Date.parse(expiresAt), now + 300000);
  assert.equal(new URL(url).origin, origin);
  assert.match(new URL(url).pathname, /^\/v1\/images\/[a-f0-9]{64}\.png$/);
  const local = base + new URL(url).pathname;
  const head = await fetch(local, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get("access-control-allow-origin"), "https://web.telegram.org");
  assert.match(head.headers.get("content-disposition"), /^attachment; filename=".*\.png"$/);
  assert.equal(head.headers.get("content-length"), String(png.length));
  assert.equal(await head.text(), "");
  Date.now.mock.mockImplementation(() => now + 299999);
  const get = await fetch(local);
  assert.match(get.headers.get("cache-control"), /no-store/);
  assert.deepEqual(Buffer.from(await get.arrayBuffer()), png);
  Date.now.mock.mockImplementation(() => now + 300000);
  assert.equal((await fetch(local)).status, 404);
  Date.now.mock.mockImplementation(() => now);
  assert.equal((await fetch(local, { method: "HEAD" })).status, 404);
});

test("limit upload attempts, including bad files", async t => {
  const { post } = await setup(t);
  for (let i = 0; i < 60; i++) assert.equal((await post("x")).status, 400);
  assert.equal((await post(png)).status, 429);
});
