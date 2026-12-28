import test from "node:test";
import assert from "node:assert/strict";
import { sample } from "../product/sample.mjs";
import { longestDay } from "./longest.js";
import { daylight, planRotation, solarPosition } from "./daylight.js";
import { stamp } from "../core/time.ts";

function fixture(days) {
  const s = sample();
  s.facts = s.facts.filter(f => f.kind === "membership");
  s.parts = s.parts.filter(p => p.request.source !== "schedule");
  const add = f => s.facts.push({key:String(s.facts.length),issues:[],...f});
  for (const [day,visits] of Object.entries(days)) {
    add({kind:"day",day,closed:true,scale:"usable",segments:[]});
    for (const pair of visits) {
      const [start,end] = pair.map(t => ({at:t.includes("T") ? t : day+"T"+t,precision:"second"}));
      add({kind:"visit",start,end,edges:[]});
    }
  }
  return s;
}
const short = [["08:00:00","12:06:00"]];
const may = "2026-05-05";

test("local day, gap, seconds, overlap and median without schedule",()=>{
  const s = fixture({[may]:[["07:57:00","11:13:02"],["11:15:35","19:11:00"],["12:00:00","14:00:00"]],
    "2026-01-11":short,"2026-01-14":short,"2026-01-17":short,"2026-01-18":short});
  const result = longestDay(s);
  assert.equal(result.date,"Вторник, 5 мая");
  assert.equal(result.seconds,40287);
  assert.equal(result.duration,"11 ч 11 мин");
  assert.equal(result.spans.length,2);
  assert.equal(result.fact,"В 2,7 раза дольше обычного");
  assert.deepEqual([result.start,result.end],["07:57","19:11"]);
});

test("one date, duplicate day and unusable or cutoff visits do not qualify",()=>{
  const s=fixture({[may]:short,"2026-02-02":short,"2026-12-26":[["07:00:00","13:00:00"]]});
  const days=s.facts.filter(f=>f.kind==="day");
  s.facts.push({...days[0],key:"duplicate"});
  days[1].closed=false;
  assert.equal(longestDay(s),null);
  days[1].closed=true;
  days[1].scale="partial";
  assert.equal(longestDay(s),null);
});

test("earlier tied date, then a later winner by one second",()=>{
  const s=fixture({[may]:short,"2026-01-01":short});
  const result=longestDay(s);
  assert.equal(result.day,"2026-01-01");
  assert.equal(result.title,"Один из самых длинных дней");
  s.facts.find(f=>f.kind==="visit").end.at=may+"T12:06:01";
  assert.equal(longestDay(s).day,may);
});

test("clipped midnight is not an entrance or an exit",()=>{
  const s=fixture({[may]:[["2026-05-04T22:00:00","2026-05-06T01:00:00"]],"2026-02-01":short});
  const record=longestDay(s);
  assert.equal(record.seconds,86400);
  assert.deepEqual([record.start, record.end],["",""]);
});

test("unrelated partial coverage preserves confirmed classes, ambiguous slots excluded",()=>{
  const s=sample();
  s.parts[1].status="partial";
  assert.equal(longestDay(s).fact,"В расписании 7 пар");
  const classes=s.facts.filter(l=>l.kind==="lesson" && l.start.at.startsWith("2026-10-14"));
  classes[0].subgroup="undecided";
  classes[0].common="unknown";
  assert.equal(longestDay(s).fact,"В расписании как минимум 6 пар");
  classes.forEach(l=>{l.subgroup="undecided";l.common="unknown"});
  assert.equal(longestDay(s).fact,"В 2 раза дольше обычного");
});

test("before and after lessons exclude gaps, unique entrances exclude exits",()=>{
  const s=sample();
  const day="2026-10-14";
  const lessons=s.facts.filter(l=>l.kind==="lesson" && l.start.at.startsWith(day));
  s.facts=s.facts.filter(f=>!lessons.includes(f) || f===lessons[1]);
  assert.match(longestDay(s).fact,/последней пары.*7 ч$/);
  lessons[1].end.at=day+"T18:50:00";
  assert.match(longestDay(s).fact,/До первой пары.*1 ч 30 мин$/);
  s.parts=s.parts.slice(0,1);
  const edge=s.facts.find(f=>f.kind==="edge"&&f.direction==="in");
  s.facts.push({...edge},{...edge,key:"third",time:{at:day+"T14:00:00"}});
  assert.equal(longestDay(s).fact,"3 входа за день");
});

test("winter daylight follows local hour, not playback progress",()=>{
  const day="2026-12-12";
  assert.equal(daylight(day,stamp(day+"T14:00:00")).night,0);
  assert.equal(daylight(day,stamp(day+"T19:00:00")).night,1);
});

test("Orenburg sunrise, sunset and geographic shadow direction on 14 October",()=>{
  const day="2026-10-14";
  const time = t => stamp(day+"T"+t+":00");
  for (const [t,visible] of [["07:39",false],["07:44",true],["18:26",true],["18:31",false]])
    assert.equal(solarPosition(day,time(t)).aboveHorizon,visible);
  for (const [t,expected] of [["08:10",288],["13:05",0],["17:00",60]]) {
    const [x,z] = daylight(day,time(t)).slope;
    const bearing = (Math.atan2(-x,z)-planRotation)*180/Math.PI;
    assert.ok(Math.abs((bearing-expected+540)%360-180)<1);
  }
});
