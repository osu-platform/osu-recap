import test from "node:test";
import assert from "node:assert/strict";
import { answerSheet, setTabAnswers, tabAnswers } from "./teacherAnswers.ts";
import { RecapSession } from "./session.ts";
import { sample } from "../product/sample.mjs";

const original = { scope: { profile: "synthetic" } };
const first = { key: "course A", ids: ["teacher A", "teacher B", "joint"] };
const second = { key: "course B", ids: ["lane 4", "lane 5"] };
const questions = [first, second];

test("new Node preview sessions retain the verified profile namespace, never another login", async t => {
  const html = '<div class=fio><a>Synthetic Student</a></div><div class=grplist__title>G</div>' +
    '<table class=progress_table><tr>' + [3, 'A', 'экзамен', 5, 0, 5, 0, 5, '11.03.2026', 'X']
      .map(value => '<td>' + value + '</td>').join('') + '</tr></table>';
  t.mock.method(globalThis, 'fetch', async () => new Response(html));
  let time = Date.now();
  t.mock.method(Date, 'now', () => (time += 20000));
  async function load(login) {
    const session = new RecapSession();
    try {
      const { data } = await session.login({ login, password: 'synthetic' },
        { sources: ['progress'], period: sample().period });
      return data;
    } finally { session.dispose(); }
  }
  const initial = await load('fixture-a');
  const saved = (await answerSheet(initial, questions, {})).encode(new Map([[second.key, 1]]));
  assert.equal((await answerSheet(await load('fixture-a'), questions, saved)).pending.size, 0);
  assert.equal((await answerSheet(await load('fixture-b'), questions, saved)).pending.size, 2);
});

test("tab reload restores stable options and explicit skips without labels or profile", async t => {
  const storage = new Map();
  globalThis.sessionStorage = {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  t.after(() => { setTabAnswers(); delete globalThis.sessionStorage; });
  const sheet = await answerSheet(original, questions, {});
  assert.equal(sheet.pending.size, 2);
  setTabAnswers(sheet.encode(new Map([[first.key, 0]])));
  const raw = [...storage.values()][0];
  assert.ok(!/course|teacher|synthetic|lane|joint/i.test(raw));
  const reloaded = await import("./teacherAnswers.ts?reload");
  const reordered = [second, { ...first, ids: [...first.ids].reverse() }];
  const loaded = await reloaded.answerSheet(structuredClone(original), reordered, reloaded.tabAnswers());
  assert.equal(loaded.pending.size, 0);
  assert.equal(loaded.answers.get(first.key), 2);
  assert.equal(loaded.answers.has(second.key), false);
  const foreign = await answerSheet({ scope: { profile: "other" } }, questions, tabAnswers());
  assert.equal(foreign.pending.size, 2);
  const update = await answerSheet(original, [first, { ...second, ids: ["lane 4", "lane 6"] },
    { key: "course C", ids: first.ids }], tabAnswers());
  assert.deepEqual([...update.pending], [second.key, "course C"]);
  const skipped = await answerSheet(original, questions, sheet.encode(new Map()));
  assert.equal(skipped.pending.size, 0);
  assert.equal(skipped.answers.size, 0);
});

// Model just the one read/write transaction used by the local snapshot store.
function localStore(t, initial) {
  let state = initial;
  globalThis.indexedDB = {
    open() {
      const request = { result: { close() {}, transaction() {
        const tx = {
          abort() { queueMicrotask(() => tx.onabort()); },
          objectStore() { return {
            get() {
              const read = { result: structuredClone(state) };
              queueMicrotask(() => { read.onsuccess(); tx.oncomplete(); });
              return read;
            },
            put(value) { state = structuredClone(value); },
          }; },
        };
        return tx;
      } } };
      queueMicrotask(() => request.onsuccess());
      return request;
    },
  };
  t.after(() => { delete globalThis.indexedDB; });
  return () => state.record;
}

test("answers belong to the saved copy, never extend its deadline and disappear on removal or expiry", async t => {
  const data = sample();
  const expires = Date.now() + 60000;
  const record = localStore(t, { revision: "start", record: { data, expires, salt: "test" } });
  const session = new RecapSession();
  t.after(() => session.dispose());
  const restored = await session.restore();
  const sheet = await answerSheet(restored, questions, {});
  const values = sheet.encode(new Map([[first.key, 1]]));
  await session.rememberTeachers({ ...restored }, values);
  assert.equal(record().expires, expires);
  assert.deepEqual(record().teacherAnswers, values);
  await session.rememberTeachers({ ...restored, scope: { profile: "another" } }, {});
  assert.deepEqual(record().teacherAnswers, values);
  const reopened = await session.restore();
  assert.deepEqual(session.teacherAnswers(reopened), values);
  assert.equal((await answerSheet(reopened, questions, session.teacherAnswers(reopened))).pending.size, 0);
  record().expires = Date.now() - 1;
  assert.equal(await session.restore(), undefined);
  assert.equal(record(), undefined);
  await session.rememberTeachers(restored, values);
  assert.equal(record(), undefined);
  localStore(t, { revision: "next", record: { data, expires, salt: "new", teacherAnswers: values } });
  await session.restore();
  await session.remove();
  assert.equal(await session.hasSaved(), false);
});
