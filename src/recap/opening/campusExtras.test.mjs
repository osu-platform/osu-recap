import test from "node:test";
import assert from "node:assert/strict";
import { parsePage } from "../platform/transport.ts";
import { crossingData, sportData } from "./campusExtras.js";
import { entrances } from "./entries.js";

const bounds = { from: "2026-03-11", until: "2026-03-12" };
const period = { bounds, campaign: "2026", mode: "calendar", zone: "Asia/Yekaterinburg",
  terms: [], calendar: "unknown", cutoff: bounds.until + "T00:00:00" };
const scope = { profile: "fixture", program: "p", group: "g" };
async function page(source, text) {
  const request = { ...scope, source, period, days: bounds, run: "r", part: "p", view: null, page: null };
  const { facts } = await parsePage({ request, text, received: period.cutoff, ok: true, http: 200 });
  return { facts, period, scope };
}
const filters = prefix => ["from", "to"].map(end =>
  `<input name="${prefix}_${end}" value="11.03.2026">`).join("");
const access = await page("scud", filters("visits_passdate") +
  '<div class="legend"><i class="p-g">В учебном корпусе занятия</i></div>' +
  '<div class="day_graph"><span class="date_visit">11.03.2026</span><div class="peaces-container">' +
  '<div class="p-g" title="09:00 (3: 2) - 11:00 (17: 4)"></div></div></div>');

test("both local labels, opaque identifiers and only one entrance", () => {
  const edges = access.facts.filter(f => f.kind === "edge");
  assert.deepEqual(edges.map(e => e.location), [{ building: "3", gate: "2" }, { building: "17", gate: "4" }]);
  for (const e of edges) {
    assert.match(e.point.gate, /^[a-f0-9]{64}$/);
    assert.match(e.point.building, /^[a-f0-9]{64}$/);
  }
  assert.equal(entrances(access).total, 1);
  assert.equal(entrances(access).leader.id, "3");
  assert.deepEqual(crossingData(access), { from: "3", to: "17", count: 1, tied: false });
});

test("reject returns, broken references, duplicate and uncertain boundaries", () => {
  for (const change of [
    (v, e) => { e.location.building = "03"; },
    (v, e) => { e.location.building = "?"; },
    (v, e) => { e.issues.push("conflict"); },
    (v, e) => { e.direction = "in"; },
    (v, e) => { e.time = { at: bounds.from + "T15:00:00" }; },
    v => v.edges.reverse(), v => v.edges.pop(), v => { v.edges[1] = "other"; },
  ]) {
    const s = structuredClone(access);
    change(s.facts.find(f => f.kind === "visit"), s.facts.find(f => f.direction === "out"));
    assert.equal(crossingData(s), null);
  }
  const visit = access.facts.find(f => f.kind === "visit");
  assert.equal(crossingData({ ...access, facts: [...access.facts, visit] }).count, 1);
});

test("journal retains room, only practical PE slots contribute", async () => {
  const cells = ["11.03.2026", 2, "09:40-11:10", "Физическая культура и спорт (пз)",
    "общая", 'Ст. "Прогресс"', "нет", "A", "", "—"];
  const s = await page("attendance", filters("attendance_date") +
    '<table class="attendance_table" data-group="G"><tr>' +
    cells.map(c => "<td>" + c + "</td>").join("") + "</tr></table>");
  const lesson = s.facts.find(f => f.kind === "lesson");
  assert.equal(lesson.room, 'ст. "прогресс"');
  assert.deepEqual(sportData(s), { count: 1, places: [["Стадион «Прогресс»", 1]] });
  for (const room of ["ФОЗ-спортзал", "3-111а", "Общ.№7-011"]) {
    lesson.room = room;
    assert.equal(sportData(s).places.length, 1);
  }
  for (const change of [{ subject: "Спортивное программирование" }, { format: "лк" },
    { state: "cancelled" }, { modality: "online" }, { issues: ["conflict"] }]) {
    assert.equal(sportData({ ...s, facts: [{ ...lesson, ...change }] }), null);
  }
});
