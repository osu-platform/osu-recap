import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { finaleData, yearPassData, passSummary } from "./yearPass.js";

test("synthetic snapshot uses campus and schedule, skips unidentified subjects", () => {
  const view = passSummary(yearPassData(sample()));
  assert.deepEqual(view.hero, ["600 ч", "в университете"]);
  assert.equal(view.line, "349 пар в расписании");
  assert.equal(view.greeting, "С Новым годом!");
});

test("independent export choices keep all academic results together", () => {
  const data = finaleData(2031, "Мой 2031 в ОГУ", "91 ч 23 мин", {total: 43, ranking: [{}, {}]},
    { known: 40, attended: 32, percent: 80 },
    { mean: 4.5, grades: [{grade: 5, count: 3}, {grade: 4, count: 3}], credits: 2 });
  const clean = passSummary(data);
  assert.equal(clean.line, "43 пары в расписании · 2 дисциплины");
  assert.deepEqual(clean.rows, []);
  assert.doesNotMatch(JSON.stringify(clean), /80%|4,5|зачёт|пятёр/);
  const attendance = passSummary(data, ["presence"]);
  assert.equal(attendance.rows.length, 1);
  assert.equal(attendance.rows[0].detail, "32 из 40 пар с данными");
  const results = passSummary(data, ["grades"]);
  assert.equal(results.rows.length, 1);
  assert.equal(results.rows[0].detail, "3 пятёрки · 2 зачёта");
  assert.equal(results.rows[0].value, "4,5");
  assert.deepEqual(passSummary(data, ["presence", "grades"]).rows, data.options);
});

test("sparse profiles, small base, no fives, credits alone and known zero", () => {
  const sparse = finaleData(2031, "Моя первая осень в ОГУ", null, {total: 1, ranking: [{}]},
    {known: 2, attended: 1, percent: 50}, {grades: [], credits: 1});
  assert.deepEqual(sparse.hero, ["1 пара", "в расписании"]);
  assert.equal(sparse.line, "1 дисциплина");
  assert.equal(sparse.options[0].caption, "Посещено 1 из 2 пар с данными");
  assert.equal(sparse.options[1].caption, "1 зачёт");
  const other = finaleData(2031, "", null, null, {known: 12, attended: 0, percent: 0},
    {mean: 4, grades: [{grade: 4, count: 5}]});
  assert.equal(other.options[0].value, "0%");
  assert.equal(other.options[1].detail, "5 итоговых оценок");
});
