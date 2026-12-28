import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { iso, stamp } from "../core/time.ts";
import { attendanceSummary, earlyData, streakData } from "./attendance.js";

const source = sample();
const base = source.facts.find(f => f.kind === "lesson");
const friday = "2026-09-04", monday = "2026-09-07";
function lesson(date, hour = "08", seconds = 5400, late = false) {
  const slot = date + "T" + hour + ":00:00";
  const clock = offset => ({ at: iso(stamp(slot) + offset) });
  const segment = (a,b,meaning) => ({ start: clock(a), end: clock(b), meaning, issues: [] });
  const start = late ? 5400 - seconds : 0, end = start + seconds;
  return { ...base, key: slot, slot, start: clock(0), end: clock(5400),
    origin: "attendance", gates: "yes", segments: [
      ...(start ? [segment(0,start,"none")] : []),
      segment(start,end,"target"),
      ...(end < 5400 ? [segment(end,5400,"none")] : []),
    ] };
}
function fixture(...rows) {
  return { ...source, facts: [...source.facts.filter(f => f.kind === "membership"), ...rows],
    parts: [...source.parts, { request: { source: "attendance" }, accepted: [source.period.bounds] }] };
}
const a = lesson(friday), b = lesson(monday);
const streak = (...rows) => streakData(fixture(...rows));

test("no data or no early starts", () => {
  assert.equal(earlyData(null), null);
  assert.equal(streakData(fixture()), null);
  assert.deepEqual(attendanceSummary(null), { total: 0, known: 0, attended: 0 });
  assert.equal(earlyData(fixture()), null);
  assert.equal(earlyData(fixture({ ...lesson(friday,"10"), pair: 1 })).variant, "none");
});

test("75% inclusive, late arrival, invalid scale, ordinary classes only", () => {
  const s = fixture(lesson("2026-03-02","08",4050), lesson(friday,"08",4050,true),
    lesson(monday,"08",4049), { ...lesson("2026-09-08"), segments: a.segments },
    { ...lesson(friday,"10"), format: "экз" }, lesson(friday,"12"));
  assert.deepEqual(earlyData(s), { variant: "early", days: 4, later: 0, afternoon: 0,
    frequency: 4, times: ["08:00"], partial: false, total: 4, spring: 1, autumn: 3, compare: true,
    known: 3, attended: 2, onTime: 1 });
  assert.deepEqual(attendanceSummary(s), { total: 5, known: 4, attended: 3 });
  assert.equal(streak(lesson(friday,"08",4050),b).count, 2);
  assert.equal(streak(lesson(friday,"08",4049),b), null);
});

test("first semester and missing scales", () => {
  const s = fixture({ ...a, segments: null }, { ...b, gates: "unknown" });
  s.facts[0] = { ...s.facts[0], from: "2026-09-01" };
  assert.deepEqual(earlyData(s), { variant: "early", days: 2, later: 0, afternoon: 0,
    frequency: 2, times: ["08:00"], partial: false, total: 2, spring: 0, autumn: 2, compare: false,
    known: 0, attended: 0, onTime: 0 });
  assert.equal(streakData(s), null);
});

const mornings = (...hours) => fixture(...hours.map((hour, i) =>
  lesson("2026-09-" + String(i + 1).padStart(2, "0"), hour)));

test("first regular start per day, strict afternoon majority and minimum", () => {
  const s = mornings("13","14","13","10","10");
  s.facts.push(lesson("2026-09-04","15"), { ...lesson("2026-09-01"), format: "экз" });
  const data = earlyData(s);
  assert.equal(data.variant, "afternoon");
  assert.equal(data.days, 5);
  assert.equal(data.afternoon, 3);
  assert.deepEqual(data.times, ["13:00"]);
  assert.equal(data.frequency, 2);
  assert.equal(earlyData(mornings("13","13","10")).variant, "none");
  assert.equal(earlyData(mornings("13","13","13","10","10","10")).variant, "none");
});

test("ties, partial coverage and a class before the 08:00 slot", () => {
  const s = mornings("11","10","11","10");
  assert.deepEqual(earlyData(s).times, ["10:00","11:00"]);
  s.parts = [];
  assert.equal(earlyData(s).variant, "usual");
  const data = earlyData(fixture(lesson(friday,"06"), a));
  assert.equal(data.variant, "usual");
  assert.equal(data.later, 0);
});

test("rare threshold counts only days starting strictly after eight", () => {
  const hours = ["07","08",...Array(8).fill("10")];
  const data = earlyData(mornings(...hours));
  assert.equal(data.variant, "rare");
  assert.equal(data.later, 8);
  assert.equal(data.total, 1);
  const before = earlyData(mornings("08", ...Array(9).fill("06")));
  assert.equal(before.variant, "rare");
  assert.equal(before.later, 0);
  assert.equal(earlyData(mornings(...hours.slice(1))).variant, "early");
  assert.equal(earlyData(fixture(lesson("2026-01-15"), a)).compare, false);
});

test("weekend, distinct days, summer break and missing journal coverage", () => {
  const middle = lesson(friday,"10");
  assert.deepEqual(streak(b,middle,a), { count: 3, days: 2, from: friday, to: monday });
  assert.equal(streak(lesson("2026-06-05"),a), null);
  assert.equal(streak(a,{ ...middle, segments: null },b), null);
  const s = fixture(a,b);
  s.parts.at(-1).accepted = [{ from: friday, until: "2026-09-05" },
    { from: monday, until: "2026-09-08" }];
  assert.equal(streakData(s), null);
  s.parts.at(-1).accepted[0].until = monday;
  assert.equal(streakData(s).count, 2);
});

test("unresolved alternatives break the streak until assigned", () => {
  const s = fixture(a,b,...["1","2"].map(group => ({ ...lesson(friday,"10"),
    key: group, subgroup: group, subject: "Курс " + group, common: "no" })));
  assert.equal(streakData(s).count, 3);
  s.facts.find(f => f.subgroup === "1").segments[0].meaning = "none";
  assert.equal(streakData(s), null);
  s.facts.push({ kind: "assignment", program: "p", group: "g", subject: "Курс 2",
    subgroup: "2", days: s.period.bounds, issues: [] });
  assert.equal(streakData(s).count, 3);
  assert.equal(attendanceSummary(s).total, 3);
});

test("ambiguous slot blocks even when omitted from resolved lessons", () => {
  const alternatives = ["А","Б"].map(subject => ({ ...lesson(friday,"10"),
    key: subject, subject, origin: "schedule", segments: null }));
  assert.equal(streak(a,b,...alternatives), null);
  assert.equal(streak(a,b,{ ...lesson(friday,"10"), format: "конс" }).count, 2);
});
