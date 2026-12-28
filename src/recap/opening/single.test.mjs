import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { stamp, iso } from "../core/time.ts";
import { singleData } from "./single.js";

const source = sample();
const base = source.facts.find(f => f.kind === "lesson");
function lesson(date = "2026-09-05", hour = "08", seconds = 5400) {
  const slot = date + "T" + hour + ":00:00";
  const clock = offset => ({ at: iso(stamp(slot) + offset) });
  const segment = (a, b, meaning) => ({ start: clock(a), end: clock(b), meaning, issues: [] });
  return { ...base, slot, key: slot, start: clock(0), end: clock(5400),
    origin: "attendance", gates: "yes", segments: [
      segment(0, seconds, "target"),
      ...(seconds < 5400 ? [segment(seconds, 5400, "none")] : []),
    ] };
}
function fixture(...rows) {
  return { ...source, facts: [...source.facts.filter(f => f.kind === "membership"), ...rows],
    parts: [...source.parts, { request: { source: "attendance" }, accepted: [source.period.bounds] }] };
}
const first = lesson(), later = lesson(undefined, "10");
const data = (...rows) => singleData(fixture(...rows));

test("only confirmed regular attendance, inclusive threshold", () => {
  assert.equal(singleData(null), null);
  assert.equal(data(), null);
  assert.equal(data(lesson(undefined, "08", 4050)).value, "1 день");
  assert.equal(data(lesson(undefined, "08", 4049)), null);
  for (const change of [{ segments: null }, { gates: "unknown" }, { modality: "online" },
    { origin: "schedule" }, { format: "экз" }, { segments: later.segments }]) {
    assert.equal(data({ ...first, ...change }), null);
  }
});

test("every additional class counts, including missed classes and unresolved slots", () => {
  for (const format of ["экз", "конс", "пз"]) {
    assert.equal(data(first, { ...later, format, segments: null }), null);
  }
  assert.equal(data(first, { ...later, issues: ["conflict"] }), null);
  assert.equal(data(first, later, { ...later, key: "another", gates: "no" }), null);
  assert.equal(data(first, { ...later, state: "cancelled" }).detail, "1 раз — в субботу");
});

test("selected subgroup and duplicate timetable row count once", () => {
  const chosen = { ...first, subgroup: "1", common: "no" };
  const other = { ...chosen, key: "other", subgroup: "2", segments: null };
  const choice = { kind: "assignment", issues: [], program: first.program, group: first.group,
    subject: first.subject, subgroup: "1", days: source.period.bounds };
  assert.equal(data(chosen, other, choice, { ...chosen, origin: "schedule", key: "plan" }).count, 1);
  assert.equal(data(chosen, other, { ...choice, subgroup: "2" }), null);
});

test("incomplete coverage, cutoff and future days", () => {
  assert.equal(singleData({ ...fixture(first), parts: [] }), null);
  assert.equal(data(lesson("2026-12-26"), lesson("2026-12-27")), null);
});

test("day forms and personal detail", () => {
  const rows = Array.from({ length: 11 }, (_, i) => lesson("2026-09-" + String(i + 1).padStart(2, "0")));
  assert.equal(data(...rows).value, "11 дней");
  assert.equal(data(...rows).detail, "1 раз — в субботу");
  assert.equal(data(first, lesson("2026-09-12")).detail, "2 раза — в субботу");
  assert.equal(data(...rows.slice(5, 10)).detail, "5 раз — к 8 утра");
  assert.equal(data(rows[0], rows[1]).value, "2 дня");
  assert.equal(data(rows[0], rows[1]).detail, "2 раза — к 8 утра");
});
