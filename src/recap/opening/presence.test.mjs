import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { iso, stamp } from "../core/time.ts";
import { presenceData, subjectPresenceData } from "./presence.js";

const source = sample();
const base = source.facts.find(f => f.kind === "lesson");
function fixture(...rows) {
  return { period: source.period, facts: [
    ...source.facts.filter(f => f.kind === "membership"), ...rows,
  ] };
}

function lesson(subject, index, seconds = 5400) {
  const clock = offset => ({ at: iso(stamp("2026-09-01T08:00:00") + index * 86400 + offset) });
  const segment = (a, b, meaning) => ({ start: clock(a), end: clock(b), meaning, issues: [] });
  const slot = subject + index;
  return { ...base, key: slot, slot, subject, start: clock(0), end: clock(5400),
    gates: "yes", origin: "attendance", segments: seconds === null ? [] : [
      segment(0, seconds, "target"),
      ...(seconds < 5400 ? [segment(seconds, 5400, "none")] : []),
    ] };
}

function course(name, attended, known, unknown = 0, offset = 0) {
  return Array.from({ length: known + unknown }, (_, i) =>
    lesson(name, offset + i, i >= known ? null : i < attended ? 5400 : 4049));
}

test("75% inclusive, no partial credit, missing and malformed scales stay unknown", () => {
  const row = lesson("А", 2);
  assert.equal(presenceData(null), null);
  assert.equal(presenceData(fixture({ ...row, gates: "no" })), null);
  assert.deepEqual(presenceData(fixture(
    lesson("А", 0, 4050), lesson("А", 1, 4049), { ...row, segments: lesson("А", 1).segments },
    lesson("А", 3, null), { ...lesson("А", 4), format: "экз" },
    { ...lesson("А", 5), state: "cancelled" }, lesson("А", 200),
  )), { total: 4, known: 2, attended: 1, unknown: 2, percent: 50 });
});

test("selected personal subgroup survives subject grouping", () => {
  const options = ["1", "2"].map(group => ({ ...lesson("А", 4, group === "1" ? 4049 : 5400),
    key: group, subgroup: group, common: "no" }));
  const s = fixture(...course("А", 4, 4), ...options);
  assert.equal(subjectPresenceData(s), null);
  s.facts.push({ kind: "assignment", program: base.program, group: base.group, subject: "А",
    subgroup: "2", days: s.period.bounds, issues: [] });
  assert.equal(subjectPresenceData(s)[0].attended, 5);
  assert.equal(presenceData(s).total, 5);
});

test("minimum sample and coverage, exact ratios, ties and top three", () => {
  assert.equal(subjectPresenceData(null), null);
  const s = fixture(...course("Раз", 1, 1), ...course("Мало", 5, 5, 6, 1),
    ...course("Б", 4, 5, 5, 12), ...course("А", 8, 10, 0, 22), ...course("В", 5, 6, 0, 32),
    ...course("Г", 3, 5, 0, 38));
  const rows = subjectPresenceData(s);
  assert.deepEqual(rows.map(r => r.subject), ["В", "А", "Б"]);
  assert.equal(rows[2].unknown, 5);
  assert.equal(rows[2].percent, 80);
});
