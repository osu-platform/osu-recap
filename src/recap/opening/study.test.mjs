import test from "node:test";
import assert from "node:assert/strict";
import {sample} from "../product/sample.mjs";
import {studyData} from "./study.js";

const source = sample();
const base = source.facts.find(f => f.kind === "lesson");
function lesson(day, overrides = {}) {
  const slot = "2026-09-" + String(day).padStart(2,"0") + "T08:00:00";
  return {...base, key:slot, slot, subject:"физика", format:"лк",
    start:{at:slot}, end:{at:slot.replace("08:00","09:20")}, ...overrides};
}
function fixture(...rows) {
  return {...source, facts:[...source.facts.filter(f => f.kind==="membership"), ...rows]};
}

test("synthetic timetable has one cell per slot and no displayable subject keys", () => {
  const data = studyData(source);
  assert.ok(data.total > 0);
  assert.equal(data.weeks.flatMap(w => w.cells).length, data.total);
  assert.equal(data.unknown, data.total);
  assert.equal(data.canGuess,false);
});

test("deduplicate, exclude controls and round once", () => {
  const data = studyData(fixture(lesson(1),lesson(1,{key:"journal",origin:"attendance"}),
    lesson(2,{format:"практика"}),lesson(3,{format:"лб"}),lesson(4,{format:"экз"}),
    lesson(5,{state:"cancelled"}),lesson(6,{format:undefined}),lesson(7,{state:"replaced"})));
  assert.deepEqual(data.rows.map(row => row.count),[1,1,1]);
  assert.equal(data.hours,4);
  assert.equal(data.partial,false);
});

test("one slot across subgroups, explicit reassignment and missing coverage", () => {
  const s = fixture(...["1","2"].map(group => lesson(1,{key:group,subgroup:group,common:"no"})));
  assert.equal(studyData(s).total,1);
  s.facts.at(-1).subject="химия";
  const choice = {kind:"assignment",issues:[],program:"p",group:"g",subject:"химия",
    subgroup:"2",days:s.period.bounds};
  s.facts.push(choice);
  s.parts=[];
  assert.equal(studyData(s).ranking[0].name,"Химия");
  assert.ok(studyData(s).partial);
  choice.subject="физика";
  choice.subgroup="1";
  assert.equal(studyData(s).ranking[0].name,"Физика");
});

test("period, ties and unnamed subjects", () => {
  const name="проектирование и анализ алгоритмов обработки информации";
  const s=fixture(lesson(1),lesson(2,{subject:name}),lesson(3,{subject:name+" II"}));
  s.period={...s.period,bounds:{...s.period.bounds,from:"2026-09-02"}};
  const data=studyData(s);
  assert.equal(data.total,2);
  assert.equal(data.ranking.length,2);
  assert.equal(data.canGuess,false);
  s.facts.push(lesson(4,{subject:name}));
  assert.ok(studyData(s).canGuess);
  s.facts.push(lesson(5,{subject:""}));
  assert.equal(studyData(s).canGuess,false);
  assert.equal(studyData(fixture()),null);
});

test("only scheduled regular lessons establish the calendar year", () => {
  const month = (m, overrides) => {
    const row = lesson(1, overrides);
    row.slot = row.key = row.start.at = row.start.at.replace("-09-", "-"+m+"-");
    row.end.at = row.end.at.replace("-09-", "-"+m+"-");
    return row;
  };
  const label = (...rows) => studyData(fixture(...rows)).periodLabel;
  for (const format of ["пз","лекция","лб"]) {
    assert.equal(label(month("09"),month("02",{format})), "за 2026 год");
  }
  assert.equal(label(month("01"),month("09"),month("12")), "по расписанию");
  assert.equal(label(month("01"),month("02"),month("09")), "за 2026 год");
  assert.equal(label(month("03"),month("12")), "по расписанию");
  assert.equal(label(month("02"),month("06")), "по расписанию");
  assert.equal(label(month("02",{format:"экз"}),month("09")), "по расписанию");
  assert.equal(label(month("02",{state:"cancelled"}),month("09"),month("12")), "за осенний семестр");
  assert.equal(label(month("12")), "по расписанию");
  const s = fixture(month("02"),month("09"),month("12"));
  s.period = {...s.period,mode:"term"};
  assert.equal(studyData(s).periodLabel,"по расписанию");
  s.period.bounds = {from:"2026-09-01",until:"2027-02-08"};
  assert.equal(studyData(s).periodLabel,"за осенний семестр");
  s.period.calendar = "unknown";
  assert.equal(studyData(s).periodLabel,"по расписанию");
});
