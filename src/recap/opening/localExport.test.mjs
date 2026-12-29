import test from "node:test";
import assert from "node:assert/strict";
import { telegramExport } from "./localExport.js";

const origin = "https://osu-recap-tmp.davg-team.ru";
const url = origin + "/v1/images/" + "a".repeat(64) + ".png";
const png = new Blob(["chosen"], { type: "image/png" });

function setup(version = 8) {
  const calls = [], requests = [];
  const response = { url, expiresAt: new Date(Date.now() + 300000).toISOString() };
  const host = {
    Telegram: { WebApp: {
      isVersionAtLeast: min => version >= Number(min),
      shareToStory: (...args) => calls.push(args),
      downloadFile: (...args) => calls.push(args),
    } },
    fetch: async (...args) => {
      requests.push(args);
      return { ok: true, json: async () => response };
    },
  };
  return { host, calls, requests, response, actions: telegramExport(png, host, origin) };
}

test("no transfer on preview or without approved build origin and SDK", () => {
  const { host, requests } = setup();
  assert.equal(telegramExport(png, host, ""), null);
  assert.equal(telegramExport(png, host, origin + ".other"), null);
  assert.equal(telegramExport(png, {}, origin), null);
  assert.equal(setup(7.7).actions, null);
  assert.equal(setup(7.8).actions.download, null);
  assert.equal(requests.length, 0);
});

test("one raw PNG for both actions and only the validated link reaches Telegram", async () => {
  const { actions, requests, calls } = setup();
  const { signal } = new AbortController();
  await actions.story(signal);
  await actions.download(signal);
  assert.equal(requests.length, 1);
  for (const [endpoint, init] of requests) {
    assert.equal(endpoint, origin + "/v1/images");
    assert.equal(init.body, png);
    assert.deepEqual(init, {
      method: "POST", headers: { "Content-Type": "image/png" }, body: png,
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      cache: "no-store", signal,
    });
  }
  assert.deepEqual(calls, [[url, { text: "@OSUrecapBot" }], [{ url, file_name: "ogu-recap.png" }]]);
});

test("ignore parallel taps and renew before expiry, isolated to one export", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { host, actions, requests, calls, response } = setup();
  const { signal } = new AbortController();
  await Promise.all([actions.story(signal), actions.story(signal)]);
  assert.equal(calls.length, 1);
  await actions.download(signal);
  assert.equal(requests.length, 1);
  now += 271000;
  response.expiresAt = new Date(now + 300000).toISOString();
  await actions.download(signal);
  assert.equal(requests.length, 2);
  await telegramExport(png, host, origin).story(signal);
  assert.equal(requests.length, 3);
});

test("foreign, stale, malformed and redirected responses never reach Telegram", async () => {
  const { actions, host, calls, response } = setup();
  const { signal } = new AbortController();
  for (const bad of [url.replace(origin, origin + ".other"), url + "?x", url + "#x",
    url.replace("images/", "images/../images/"), url.replace("https:", "http:"), url.slice(1)]) {
    response.url = bad;
    await assert.rejects(actions.story(signal));
  }
  response.url = url;
  response.expiresAt = new Date(0).toISOString();
  await assert.rejects(actions.story(signal));
  host.fetch = async () => ({ ok: true, redirected: true });
  await assert.rejects(actions.download(signal));
  assert.deepEqual(calls, []);
});

test("returning to a cancelled variant can retry before stale fetch finishes", async () => {
  const { host, actions, calls, response } = setup();
  const first = new AbortController();
  const fetch = host.fetch;
  let finish;
  host.fetch = () => new Promise(resolve => { finish = resolve; });
  const stale = actions.story(first.signal);
  first.abort();
  host.fetch = fetch;
  await actions.download(new AbortController().signal);
  assert.equal(calls.length, 1);
  finish({ ok: true, json: async () => response });
  await stale;
  assert.equal(calls.length, 1);
});

test("abort before upload or during JSON decoding discards stale choices", async () => {
  const { host, actions, calls, requests, response } = setup();
  const controller = new AbortController();
  controller.abort();
  await actions.story(controller.signal);
  assert.equal(requests.length, 0);
  const next = new AbortController();
  host.fetch = async () => ({ ok: true, json: async () => {
    next.abort();
    return response;
  } });
  await actions.download(next.signal);
  assert.deepEqual(calls, []);
});
