import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { shortestData, dawnData, weekdayData } from "./records.js";
import { shareFact } from "./shareFact.js";

function fixture() {
  const s = sample();
  s.period = { ...s.period, mode: "term", terms: ["autumn"] };
  s.facts = s.facts.filter(f => ["membership", "lesson"].includes(f.kind));
  const add = f => s.facts.push({ issues: [], key: "test-" + s.facts.length, ...f });
  function day(date, pairs, closed = true) {
    add({ kind: "day", day: date, closed, scale: "usable", segments: [] });
    const clock = time => ({ at: date + "T" + time + ":00", precision: "minute" });
    for (const [a, b] of pairs) add({ kind: "visit", start: clock(a), end: clock(b), edges: [] });
  }
  return { s, day, add };
}

test("closed days only, overlap counted once, gaps excluded, ties retained", () => {
  const { s, day } = fixture();
  day("2026-10-12", [["08:00", "09:00"], ["08:30", "09:30"], ["11:00", "11:30"]]);
  day("2026-10-13", [["09:00", "11:00"]]);
  day("2026-10-14", [["09:00", "13:00"]]);
  day("2026-10-15", []);
  day("2026-10-16", [["09:00", "09:01"]], false);
  day("2026-10-19", [["09:00", "11:00"]]);
  const { day: date, seconds, longest, count, ranges } = shortestData(s);
  assert.deepEqual([date, seconds, longest, count], ["2026-10-12", 7200, 14400, 3]);
  assert.deepEqual(ranges, [["08:00", "09:30"], ["11:00", "11:30"]]);
  const race = weekdayData(s);
  assert.deepEqual(race.totals, [14400, 7200, 14400, 0, 0, 0, 0]);
  assert.deepEqual(race.leaders, [0, 2]);
  assert.deepEqual(race.next, [1]);
  assert.deepEqual(race.frames.at(-1), race.totals);
  s.parts = s.parts.map(p => ({ ...p, accepted: [{ from: "2026-10-12", until: "2026-10-13" }] }));
  assert.equal(weekdayData(s), null);
  assert.equal(shortestData(s), null);
});

test("earliest local entry only, no guessed lead without schedule coverage", () => {
  const { s, add } = fixture();
  const edge = (at, direction = "in", issues = []) =>
    add({ kind: "edge", time: { at, precision: "minute" }, direction, issues });
  edge("2026-10-14T05:00:00", "out");
  edge("2026-10-14T06:00:00", "in", ["conflict"]);
  edge("2026-12-27T04:00:00");
  assert.equal(dawnData(s), null);
  edge("2026-10-12T10:00:00");
  edge("2026-10-14T07:40:00");
  assert.deepEqual(dawnData(s), { day: "2026-10-14", clock: "07:40", lead: 1800, days: 2 });
  s.parts = s.parts.filter(p => p.request.source !== "schedule");
  assert.equal(dawnData(s).lead, null);
});

test("new previews export only their aggregate fields", () => {
  const share = { value: "2 ч", label: "Итог", detail: "" };
  for (const id of ["shortest", "dawn", "weekday", "crossing", "sport", "presence", "subject-presence"]) {
    assert.deepEqual(shareFact({ id, title: "07:40", share }, {}), share);
  }
});
