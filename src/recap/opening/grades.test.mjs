import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { gradesData } from "./grades.js";

const base = sample();
const part = { request: { source: "progress", part: "progress" }, status: "complete", issues: [] };
const row = (value, extra = {}) => ({
  kind: "control", program: base.scope.program, term: "2", subject: "А", control: "экзамен",
  point: null, attempt: null, current: "unknown", posted: "2026-06-15", issues: [],
  modules: [5, 5].map(value => ({ mark: { type: "five", value } })),
  final: { type: "five", value }, ...extra,
});
const data = (facts, period = {}, overrides = {}) => gradesData({
  ...base, facts, parts: [part], period: { ...base.period, cutoff: "2026-12-20T12:00:00", ...period },
  ...overrides,
});

test("calendar dates and cutoff, including the last day", () => {
  for (const posted of [null, "2025-12-31", "2026-02-30", "2026-12-21", "2027-01-01"])
    assert.equal(data([row(4, { posted })]), null);
  for (const posted of ["2026-01-01", "2026-12-20"])
    assert.equal(data([row(4, { posted })]).mean, 4);
});

test("semester requires matching term and date", () => {
  const period = { mode: "term", terms: ["2"], bounds: { from: "2026-02-01", until: "2026-07-01" } };
  assert.equal(data([row(3, { term: "3" })], period), null);
  assert.equal(data([row(3, { posted: "2026-07-01" })], period), null);
  assert.equal(data([row(3)], period).mean, 3);
});

test("duplicates and retakes", () => {
  const current = row(4, { current: "yes", attempt: "b" });
  assert.equal(data([row(2), row(4)]), null);
  assert.equal(data([row(2, { current: "no" })]), null);
  assert.deepEqual(data([row(2), current, { ...current }]), {
    mean: 4, grades: [{ grade: 4, count: 1 }], credits: null, controls: { exams: 1 },
  });
  assert.equal(data([row(2), { ...current, posted: "2026-12-23" }]).mean, 2);
});

test("only posted finals, no modules, missing or stale reports", () => {
  for (const type of ["blank", "unknown", "conflict", "absent", "otherScale"])
    assert.equal(data([row(null, { final: { type } })]), null);
  assert.equal(data([row(5)], {}, { parts: [] }), null);
  assert.equal(data([row(5)], {}, { staleParts: ["progress"] }), null);
});

test("binary passes are separate and do not affect the mean", () => {
  const credit = row(null, { control: "зачёт", final: { type: "binary", pass: true } });
  assert.deepEqual(data([credit]), { mean: null, grades: [], credits: 1, controls: {} });
  assert.equal(data([{ ...credit, final: { type: "binary", pass: false } }]), null);
  assert.deepEqual(data([credit, row(5), row(2, { subject: "Б" })]), {
    mean: 3.5, grades: [{ grade: 5, count: 1 }, { grade: 2, count: 1 }], credits: 1,
    controls: { exams: 2 },
  });
});

test("breakdown matches the same finals including twos, excluding superseded attempts", () => {
  const current = row(2, { current: "yes", control: "диф. зачёт" });
  const result = data([
    current, { ...current }, row(5, { current: "no", control: current.control }),
    row(3, { control: "зачет с оценкой" }), row(4, { control: "курсовой проект" }),
    row(5, { control: "практика" }), row(5), row(2, { subject: "Б", posted: "2025-12-20" }),
    row(4, { subject: "В", issues: ["conflict"] }),
  ]);
  assert.deepEqual(result.controls, { exams: 1, graded: 2, course: 1, other: 1 });
  assert.equal(result.mean, 3.8);
});
