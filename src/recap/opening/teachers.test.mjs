import test from "node:test";
import assert from "node:assert/strict";
import { parsePage } from "../platform/transport.ts";
import { snapshot, publicCard } from "../core/index.ts";
import { teacherData, teacherReview } from "./teachers.js";
import { studyData } from "./study.js";

const scope = { profile: "test", group: "g", program: "p" };
const period = {
  bounds: { from: "2026-03-11", until: "2026-03-25" },
  cutoff: "2026-03-26T12:00:00", zone: "Asia/Yekaterinburg", mode: "calendar",
  terms: ["2"], calendar: "official", campaign: "2026",
};
const a = "Тестова Анна Петровна", b = "Тестова Алла Павловна";
const c = "Примеров-Второй В.Г.";
const row = (day, names, subject = "Физика (лк)", early = false, group = "общая") =>
  [day + ".03.2026", early ? 1 : 2, early ? "08:00-09:30" : "09:40-11:10",
    subject, group, "101", names];

async function page(source, rows) {
  const journal = source === "attendance";
  const request = { ...scope, source, days: period.bounds, period, run: "r", part: source,
    view: null, page: null, ...(!journal && { start: period.bounds.from }) };
  const filters = journal ? ["attendance_date_from", "attendance_date_to"] : ["start_date", "end_date"];
  const text = filters.map((name, i) =>
    '<input name="' + name + '" value="' + (i ? 24 : 11) + '.03.2026">').join("") +
    '<table class="' + (journal ? "attendance_table" : "timetable") + '" data-group="G">' +
    rows.map(cells => {
      const values = journal ? [...cells.slice(0, 6), "нет", cells[6], "", "—"] : cells;
      return "<tr><td>" + values.join("</td><td>") + "</td></tr>";
    }).join("") + "</table>";
  return parsePage({ ok: true, http: 200, request, text, received: period.cutoff });
}

test("local labels survive both sources and serialization without full names or shared labels", async () => {
  const journal = await page("attendance", [row(11, a + "<br>" + b + "; " + a), row(11, c)]);
  const schedule = await page("schedule", [row(12, a), row(13, b)]);
  const data = JSON.parse(JSON.stringify(snapshot(scope, period, [journal, schedule])));
  assert.ok(!/анна|алла|петровна|павловна/i.test(JSON.stringify(data)));
  assert.ok(!/тестова/i.test(JSON.stringify(publicCard(data, [], ["subject.teachers", "subject.count"]))));
  const review = teacherReview(data);
  const [q] = review.questions;
  assert.equal(teacherData(review.resolve()), null);
  const result = teacherData(review.resolve(new Map([[q.key, q.labels.indexOf("Вели вместе")]])));
  assert.equal(result?.total, 3);
  assert.deepEqual(result.leaders.map(r => r.count), [2, 2, 1]);
  assert.ok(result.leaders.slice(0, 2).every(r => r.name === "Тестова А. П."));
  assert.ok(result.leaders[2].name === "Примеров-Второй В. Г.");
  assert.equal(result.fact, "");
  for (const f of data.facts) delete f.teacherNames;
  assert.equal(teacherData(data), null);
});

test("earlier controls, unnamed pairs and ambiguous subjects block a later first pair", async () => {
  const part = await page("schedule", [
    row(11, c, "Физика (экз)", true), row(11, a),
    row(12, "—", "Язык (пз)", true), row(12, a),
    row(13, "—", "Язык (пз)", true, "1"), row(13, "—", "Право (пз)", true, "2"), row(13, a),
    row(14, b), row(15, b),
  ]);
  const result = teacherData(snapshot(scope, period, [part]));
  assert.ok(result?.fact === "Тестова А. П. · первых пар — 2");
  assert.deepEqual(result.leaders.map(r => r.count), [3, 2]);
});

test("a chosen subgroup contributes only its own teacher and distinct subjects", async () => {
  const part = await page("schedule", [
    row(11, a, "Физика (пз)", false, "1"), row(11, c, "Физика (пз)", false, "2"),
    row(12, "—", "Язык (лк)", true), row(12, c, "Химия (лб)"),
  ]);
  const data = snapshot(scope, period, [part]);
  data.facts.push({ kind: "assignment", issues: [], ...scope, days: period.bounds,
    subject: "физика", subgroup: "2" });
  const result = teacherData(data);
  assert.equal(result?.total, 1);
  assert.equal(teacherReview(data).questions.length, 0);
  assert.equal(result.leaders[0].count, 2);
  assert.ok(result.fact.endsWith("дисциплин — 2"));
});

const d = "Новая Е. А.", e = "Условная Ж. А.";
const together = a + "; " + c;
const schedule = async rows => snapshot(scope, period, [await page("schedule", rows)]);

test("joint review is per course, format and semester, without changing any source facts", async () => {
  const data = await schedule([
    row(11, together), row(12, together), row(13, together, "Физика (лб)"),
    row(14, together, "Алгоритмы (лб)"), row(15, together),
  ]);
  data.period = { ...period, bounds: { ...period.bounds, until: "2026-12-01" }, cutoff: "2026-12-01T00:00:00" };
  const last = data.facts.find(f => f.kind === "lesson" && f.start.at.startsWith("2026-03-15"));
  for (const clock of [last.start, last.end]) clock.at = clock.at.replace("-03-", "-09-");
  const before = JSON.stringify(data);
  const review = teacherReview(data);
  assert.equal(review.questions.length, 4);
  assert.equal(new Set(review.questions.map(q => q.subject + q.detail)).size, 4);
  const choices = new Map(review.questions.map(q => [q.key, 0]));
  const resolved = review.resolve(choices);
  assert.notEqual(resolved, data);
  assert.equal(JSON.stringify(resolved), before);
  assert.deepEqual(studyData(resolved), studyData(data));
  assert.deepEqual(teacherData(resolved).leaders.map(r => r.count), [5]);
  const changed = review.resolve(new Map(review.questions.map(q => [q.key, 1])));
  assert.notEqual(teacherData(changed).leaders[0].name, teacherData(resolved).leaders[0].name);
  assert.equal(JSON.stringify(data), before);
});

test("only a question affecting the top three is shown, skip keeps a reliable prefix", async () => {
  const rows = [11,12,13,14].map(day => row(day, d));
  rows.push(...[15,16,17].map(day => row(day, e)), row(18, together), row(19, together));
  const review = teacherReview(await schedule(rows));
  assert.equal(review.questions.length, 1);
  assert.deepEqual(teacherData(review.resolve()).leaders.map(r => r.count), [4, 3]);
  rows.push(...[20,21,22].map(day => row(day, "Третий Б. А.")));
  const safe = teacherReview(await schedule(rows));
  assert.equal(safe.questions.length, 0);
  assert.deepEqual(teacherData(safe.resolve()).leaders.map(r => r.count), [4, 3, 3]);
});

test("a split timetable offers numbered alternatives and respects strong attendance", async () => {
  const data = await schedule([11,12,13].flatMap(day => [
    row(day, a, "Спорт (пз)", false, "4"), row(day, c, "Спорт (пз)", false, "5"),
  ]));
  const review = teacherReview(data);
  const [q] = review.questions;
  assert.equal(review.questions.length, 1);
  assert.ok(q.labels.every(s => /№ [45]/.test(s)));
  assert.equal(teacherData(review.resolve()), null);
  const selected = review.resolve(new Map([[q.key, q.labels.findIndex(s => s.includes("№ 5"))]]));
  assert.ok(teacherData(selected).leaders[0].name.startsWith("Примеров"));
  assert.equal(teacherData(selected).leaders[0].count, 3);
  for (const l of data.facts.filter(f => f.kind === "lesson")) {
    Object.assign(l, { origin: "attendance", gates: "yes", modality: "onsite", issues: [],
      segments: [{ meaning: l.subgroup === "4" ? "target" : "none", start: l.start, end: l.end, issues: [] }] });
  }
  assert.equal(teacherReview(data).questions.length, 0);
  assert.ok(teacherData(data).leaders[0].name.startsWith("Тестова"));
});

test("a required third place cannot be displaced by a shorter joint course", async () => {
  const data = await schedule([
    ...[11,12,13].map(day => row(day, d)),
    ...[14,15,16].map(day => row(day, e)),
    row(17, together), row(18, together),
    row(19, "Первая А. А.; Вторая Б. Б.", "Право (пз)"),
  ]);
  const review = teacherReview(data);
  assert.deepEqual(review.questions.map(q => q.subject), ["Физика"]);
  assert.deepEqual(teacherData(review.resolve()).leaders.map(r => r.count), [3, 3]);
});
