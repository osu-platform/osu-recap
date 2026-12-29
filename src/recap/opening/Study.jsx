import React, { useLayoutEffect, useRef } from "react";
import { studyData } from "./study.js";
import winter from "./winter.webp";
import "./study.css";

const colors = ["#ffcb57", "#89d5ff", "#78ebb4"];
const mix = (a,b,t) => a + (b-a)*t;
function ease(t) {
  t = Math.max(0, Math.min(1,t));
  return t*t*(3-2*t);
}
const plural = new Intl.PluralRules("ru");
function quantity(n, one, few, many) {
  return n + " " + ({one,few}[plural.select(n)] ?? many);
}

function block(ctx, x, y, w, h, depth, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x,y,w,h+depth);
  ctx.fillStyle = "#06183555";
  ctx.fillRect(x,y+h,w,depth);
  ctx.fillStyle = "#ffffff66";
  ctx.fillRect(x,y,w,Math.min(1,h/4));
}

function paint(canvas, data, time) {
  const ctx = canvas.getContext("2d");
  ctx.setTransform(3,0,0,3,0,0);
  ctx.clearRect(0,0,320,216);
  const { weeks, rows } = data;
  const focus = weeks.reduce((a,b) => a.cells.length >= b.cells.length ? a : b);
  const cols = Math.ceil(Math.sqrt(weeks.length*1.6));
  const lines = Math.ceil(weeks.length/cols);
  const height = Math.max(...weeks.flatMap(w => w.heights));
  const zoom = ease((time-1350)/1450);
  const max = Math.max(...rows.map(r => r.count));
  const layers = Math.min(5, Math.ceil(max/50));
  const pitch = Math.min(43, 318/Math.ceil(max/layers));
  const step = 24/layers;
  weeks.forEach((week,i) => {
    const active = week === focus;
    const cx = 160 + ((i%cols) - (Math.min(cols,weeks.length - Math.floor(i/cols)*cols)-1)/2)*318/cols;
    const cy = 105 + (Math.floor(i/cols)-(lines-1)/2)*202/lines;
    week.cells.forEach(({day,slot,type,index},j) => {
      const appear = ease((time - (active ? 850*j/focus.cells.length :
        1600 + 1850*i/weeks.length + 160*j/week.cells.length))/300);
      if (!appear) return;
      const t = ease((time-3900-780*index/max-130*type)/1250);
      const size = mix(active ? Math.min(39,180/Math.max(...focus.heights)) : 0,
        Math.min(36/cols,170/lines/height), active ? zoom : appear);
      const dx = day-3, dy = slot-( (active ? mix(Math.max(...focus.heights),height,zoom) : height)-1)/2;
      const x = mix(160,cx,active ? zoom : 1) + size*(dx-.19*dy);
      const y = mix(105,cy,active ? zoom : 1) + size*(dy*.79+dx*.13) - 25*(1-appear);
      const w = mix(size*.91,pitch*.9,t);
      const h = mix(size*.55,step*.73,t);
      const target = Math.floor(index/layers)*pitch;
      const top = 36+72*type+(layers-1-index%layers)*step;
      block(ctx,mix(x-w/2,target,t),mix(y-h/2,top,t)-14*Math.sin(Math.PI*t),
        w,h,mix(size*.18,step*.22,t),colors[type]);
    });
  });
}

function Study({data,time,count,duration}) {
  const canvas = useRef(null);
  useLayoutEffect(() => paint(canvas.current,data,time),[data,time]);
  const start = ease((time-100)/480)*(1-ease((time-3450)/480));
  const final = ease((time-4000)/850);
  return <div className="study" aria-hidden="true">
    <div className="study-body">
      <div className="study-title" style={{opacity:start}}>Твоё расписание</div>
      <div style={{opacity:final}}>
        <strong>{count}</strong>
        <div className="study-period">{data.periodLabel}</div>
        <div>{duration}</div>
      </div>
      <div className="study-grid">
        <canvas width="960" height="648" ref={canvas}/>
        {data.rows.map(({label,count},i) =>
          <div key={label} style={{opacity:ease((time-4700-i*250)/700)}}>
            {label}<b style={{color:colors[i]}}>{count}</b>
          </div>)}
      </div>
    </div>
  </div>;
}

export function studyStory(snapshot, renderCampus) {
  const data = studyData(snapshot);
  if (!data) return null;
  const count = quantity(data.total,"пара","пары","пар");
  const hours = data.hours ? quantity(data.hours,"час","часа","часов") : "Меньше часа";
  const duration = data.periodLabel === "по расписанию" ? hours : hours + " по расписанию";
  return {
    id:"study", durationMs:6500,
    soundData: { weeks: data.weeks.length, cells: Math.max(...data.weeks.map(w => w.cells.length)),
      stacks: data.rows.map(r => r.count) },
    title:[count+" "+data.periodLabel,duration,...data.rows.map(r => r.label+" — "+r.count)].join(" · "),
    scene:time => <>
      {renderCampus ? renderCampus(time) : <img alt="" className="study-winter" src={winter}/>}
      <Study {...{data,time,count,duration}}/>
    </>,
  };
}
