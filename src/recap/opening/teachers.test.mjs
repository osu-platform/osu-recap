import test from "node:test";
import assert from "node:assert/strict";
import { parsePage } from "../platform/transport.ts";
import { snapshot, publicCard } from "../core/index.ts";
import { teacherData } from "./teachers.js";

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
  const result = teacherData(data);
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
    row(13, b, "Язык (пз)", true, "1"), row(13, c, "Право (пз)", true, "2"), row(13, a),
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
  assert.equal(result.leaders[0].count, 2);
  assert.ok(result.fact.endsWith("дисциплин — 2"));
});
