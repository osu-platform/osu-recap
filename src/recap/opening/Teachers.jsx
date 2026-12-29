import React from "react";
import { X, Z } from "./plan";
import { smooth } from "./entryMap";
import { teacherData } from "./teachers.js";
import "./teachers.css";

const plural = new Intl.PluralRules("ru");
const teachers = n => ({ one: "преподаватель", few: "преподавателя" }[plural.select(n)] ?? "преподавателей");
const pairs = n => n + " " + ({ one: "пара", few: "пары" }[plural.select(n)] ?? "пар");

// Follow the park side of the library, then settle opposite the long wing of № 3.
function courtyard(start, time) {
  const turn = smooth(time / 4200);
  const approach = smooth((time-1500)/6100);
  const end = [889,320,565,-0.87,0.15];
  const near = [805,220,343,-1.035,-0.006];
  return start.map((v,i) => v + (end[i]-v)*turn + (near[i]-end[i])*approach);
}

function appear(t) {
  const k = smooth(t/660);
  return {opacity:k,transform:"translateY("+(1-k)*12+"px)"};
}

function Teachers({ data, time, progress }) {
  const { total, leaders } = data;
  const count = Math.round(total*progress);
  const compact = smooth((time-3980)/520);
  const [first, ...others] = leaders;
  return <div className="teachers">
    <div className="teacher-copy">
      <div className="teacher-intro" style={{opacity:1-smooth((time-3600)/380)}}>
        <em>Твои преподаватели</em>
        <strong>{count}</strong>
      </div>
      <div className="teacher-people" style={{opacity:compact}}>
        <div>{total} {teachers(total)} за год</div>
        <em>Чаще всего в расписании</em>
        <div className="teacher-lead" style={appear(time-4300)}>
          <strong>{first.name}</strong>
          <span>{pairs(first.count)}</span>
        </div>
        <div className="teacher-peers">
          {others.map((row,i) => <div key={i} style={appear(time-5350-i*750)}>
            <strong>{row.name}</strong>
            <span>{pairs(row.count)}</span>
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}

export function teachersStory(snapshot, renderCampus) {
  const data = teacherData(snapshot);
  if (!data) return null;
  const { total, leaders } = data;
  const durationMs = 8200;
  // Same bounds and column pitch as the front wall in plan.js and world.hall.
  const width = X(871)-X(611);
  const pitch = width/Math.floor(width/10);
  return {
    id:"teachers", durationMs,
    soundData: { count: leaders.length },
    title:[total+" "+teachers(total)+" за год",
      ...leaders.map(r => r.name+" — "+pairs(r.count))].join(" · "),
    scene:time => {
      const progress = smooth((time-250)/3500);
      return <>
        {renderCampus(time, {
          previous:11, month:11, blend:1, flight:0, fade:1, open:1, end:time>=durationMs,
          camera:start => courtyard(start,time),
          facade:[smooth((time-3750)/3350), X(611), pitch, Z(511)],
        })}
        <Teachers {...{data,time,progress}} />
      </>;
    },
  };
}
