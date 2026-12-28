import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { gapData } from "./gap.js";

const source = sample();
const base = source.facts.find(f => f.kind === "lesson");
function row(start, end, subject, extra = {}, date = "2026-09-04") {
  const at = date + "T" + start + ":00";
  return { ...base, key: at + subject, slot: at, subject, start: { at },
    end: { at: date + "T" + end + ":00" }, ...extra };
}
function fixture(...rows) {
  return { ...source, facts: [...source.facts.filter(f => f.kind === "membership"), ...rows] };
}
const a = row("09:40", "11:10", "Алгоритмы");
const b = row("13:20", "14:50", "Философия");

const time = t => ({ at: "2026-09-04T" + t });
const visit = (from, to) => ({ kind:"visit", issues:[], start:time(from), end:time(to) });
const all = visit("08:00:00","18:00:00");
const segment = (start, end, meaning) => ({ start, end, meaning, issues:[] });
function journal(l, meaning = "target") {
  return { ...l, key:"journal-" + l.key, origin:"attendance", gates:"yes",
    segments:[segment(l.start, l.end, meaning)] };
}
const gap = (...rows) => gapData(fixture(...rows));

test("both journal scales, duplicate schedule rows, exact interval", () => {
  assert.deepEqual(gap(b, a, journal(a), journal(b)), {
    date:"2026-09-04", from:"11:10", to:"13:20", minutes:130,
    before:a.subject, after:b.subject, count:1, total:130,
  });
});

test("campus visits confirm classes, not the time between them", () => {
  const morning = visit("09:30:00","11:18:00");
  const afternoon = visit("13:08:00","15:00:00");
  assert.equal(gap(a,b,morning,afternoon).minutes, 130);
  assert.equal(gap(a,b,all).minutes, 130);
  assert.equal(gap(a,b,morning), null);
  assert.equal(gap(a,b,afternoon), null);
  assert.equal(gap(a,b), null);
  assert.equal(gap(a,b,{...all,issues:["conflict"]}), null);
  assert.equal(gap(a,b,{...all,end:{at:"2027-01-01T00:00:00"}}), null);
});

test("journal absence overrides campus evidence, including missing scale with explicit zero", () => {
  assert.equal(gap(a,journal(a,"none"),b,all), null);
  assert.equal(gap(a,b,journal(b,"other"),all), null);
  assert.equal(gap({...journal(a), segments:null, reported:{seconds:0}},b,all), null);
  assert.equal(gap({...journal(a), segments:null},b,all).minutes, 130);
  assert.equal(gap({...journal(a), segments:[segment(a.start,time("10:55:00"),"target")]},b,all), null);
});

test("75 percent inclusive for journal and union of visits, one second less fails", () => {
  for (const [end, expected] of [["10:47:30",130],["10:47:29",null]]) {
    const l = {...journal(a), segments:[segment(a.start,time(end),"target"),
      segment(time(end),a.end,"none")]};
    assert.equal(gap(l,b,all)?.minutes ?? null, expected);
    const v = visit("09:30:00",end);
    assert.equal(gap(a,journal(b),v,v)?.minutes ?? null, expected);
  }
});

test("60 minute minimum, cancellations and missing coverage", () => {
  assert.equal(gap(a,row("12:09","13:00","А"),all), null);
  assert.equal(gap(a,row("12:10","13:00","А"),all).minutes, 60);
  assert.equal(gap(a,{...b,state:"cancelled"},all), null);
  assert.equal(gapData({...fixture(a,b,all), parts:[]}), null);
  assert.equal(gap(a,all), null);
});

test("a missed lesson, exam or consultation cannot be skipped or become a boundary", () => {
  const middle = row("11:30","11:50","Тест");
  assert.equal(gap(a,b,journal(middle,"none"),all), null);
  for (const format of ["конс","экз"]) {
    assert.equal(gap(a,b,{...middle,format},all), null);
    assert.equal(gap(a,{...b,format},all), null);
  }
});

test("conflicts block a specific window only", () => {
  const conflict = (start,end) => ["А","Б"].map(name => row(start,end,name));
  assert.equal(gap(a,b,all,...conflict("11:30","12:00")), null);
  assert.equal(gap(a,b,all,...conflict("16:00","17:00")).minutes, 130);
  assert.equal(gap(a,b,all,row("10:45","12:20","Химия",{format:"конс"})), null);
});

test("multiple breaks sum once, never across days", () => {
  const next = journal(row("10:00","11:00","В",{},"2026-09-05"));
  assert.equal(gap(journal(b),next), null);
  const result = gap(a,b,row("15:55","17:00","Б"),next,all);
  assert.equal(result.count, 2);
  assert.equal(result.total, 195);
  assert.equal(result.minutes, 130);
});

test("unresolved alternatives cannot manufacture a break, assignment selects subject", () => {
  const s = fixture(a, all, ...["1","2"].map(group => row("13:20","14:50","Курс "+group,
    { subgroup: group, common:"no" })));
  assert.equal(gapData(s), null);
  s.facts.push({kind:"assignment", issues:[], program:"p", group:"g", subject:"Курс 2",
    subgroup:"2", days:s.period.bounds});
  assert.equal(gapData(s).after, "Курс 2");
});
