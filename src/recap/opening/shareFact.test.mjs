import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { shareFact, quantity } from "./shareFact.js";

test("share counts use Russian plural forms", () => {
  const values = [1, 2, 11, 21].map(n => quantity(n, "зачёт", "зачёта", "зачётов"));
  assert.deepEqual(values, ["1 зачёт", "2 зачёта", "11 зачётов", "21 зачёт"]);
});

test("gate locations, personal titles, dates and exact passage times stay private", () => {
  const secret = "Иванов 23.12.2026 11:37";
  const source = {
    data: { gate: { count: 21, label: secret, gate: secret } },
    day: { duration: "2 ч", start: secret, date: secret, fact: secret },
  };
  for (const id of ["familiar-gate", "longest-day"]) {
    assert.ok(!JSON.stringify(shareFact({ id, title: secret }, source)).includes(secret));
  }
  assert.throws(() => shareFact({ id: "unknown", share: secret }, source));
});

test("quiz exports only a subject count before and after the guess", () => {
  const snapshot = sample();
  for (const row of snapshot.facts) if (row.kind === "lesson") row.subject = "Секрет";
  const fact = shareFact({ id: "quiz", title: "Секрет" }, { snapshot });
  assert.equal(fact.value, "1 предмет");
  assert.ok(!JSON.stringify(fact).includes("Секрет"));
});

test("schedule export uses only structured fields regardless of the story title", () => {
  const share = { value: "09:40", label: "Начало занятий по расписанию", detail: "Чаще всего · 21 день" };
  for (const title of ["Новый заголовок", "", "Первых пар — 10"]) {
    assert.deepEqual(shareFact({ id: "early", title, share: { ...share, note: "Скрыто" } }, {}), share);
  }
});
