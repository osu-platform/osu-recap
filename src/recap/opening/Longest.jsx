import React from "react";
import { iso } from "../core/time.ts";
import { mapFrame, smooth } from "./entryMap";
import { daylight, daySky } from "./daylight";
import { Gate } from "./Gate";
import "./longest.css";

export const dayDuration = 12700;
const clockStart = 3500;

export function recordFrame(day, entrances, ms) {
  const transition = Boolean(entrances?.gate);
  const move = transition ? smooth((ms-490)/3010) : 1;
  const progress = Math.min(1, Math.max(0,(ms-(transition ? clockStart : 600))/7200));
  const now = day.first + progress*(day.last-day.first);
  return {
    ...(move < 1 ? mapFrame(entrances,5300,true,Infinity) : {}),
    move, light:daylight(day.day, now), progress, now,
    fade:1, flight:1, end:ms >= dayDuration,
  };
}

export function Longest({ day, frame, elapsed, entrances, still }) {
  const transition = Boolean(entrances?.gate);
  const result = smooth((elapsed-(transition ? 10930 : 8030))/630);
  const scale = v => (v-day.first)/(day.last-day.first)*100;
  const reveal = transition ? smooth((elapsed-1850)/830) : 1;
  return <>
    {transition && elapsed < 1150 &&
      <Gate point={entrances.gate} elapsed={5300} transition={elapsed} arrival={day.start}/>}
    <div className="record-day" style={{opacity:reveal}}>
      {still && <div className="season-stills" style={{background:daySky(frame.light,{yaw:.34,pitch:-.095,focal:1.94,aspect:.48})}}>
        <img src={still} alt="" style={{filter:"brightness("+(1-frame.light.night*.42)+")"}} />
      </div>}
      <div className="record-copy">
        <em>{day.title} в ОГУ</em>
        <div className="record-date">{day.date}</div>
        <div className="record-number">
          <strong style={{opacity:1-result,transform:`translateY(${-result*12}px)`}}>
            {iso(Math.floor(frame.now)).slice(11,16)}
          </strong>
          <strong style={{opacity:result,transform:`translateY(${(1-result)*12}px)`}}>{day.duration}</strong>
        </div>
        <div className="record-track">
          {day.spans.map(([a,b],index) =>
            <i key={a} style={{left:scale(a)+"%", width:(scale(b)-scale(a))+"%",
              "--gap":index < day.spans.length-1 ? (scale(day.spans[index+1][0])-scale(b))+"cqw" : "100cqw"}}>
              <b style={{transform:"scaleX("+Math.max(0,Math.min(1,(frame.now-a)/(b-a)))+")"}}/>
            </i>)}
        </div>
        <div className="record-bounds"><span>{day.start}</span><span>{frame.progress === 1 && day.end}</span></div>
        {day.fact && <div className="record-fact" style={{opacity:smooth((elapsed-(transition ? 11500 : 8600))/580)}}>{day.fact}</div>}
      </div>
      <div className="record-air" aria-hidden="true">
        {[0,1,2].map(i => <svg key={i} viewBox="0 0 42 17"
          style={{left:(69+i*8-frame.progress*20)+"%",top:([40,0,60][i])+"%"}}>
          <path fill="#fff3cd" d="M0 1Q14 2 21 9Q29 0 42 2Q29 5 21 16Q12 6 0 1"/>
        </svg>)}
      </div>
    </div>
  </>;
}

export function drift(stage) {
  const air = stage.host.parentElement?.parentElement?.querySelector(".record-air");
  if (!air) return;
  const motion = air.animate([{transform:"translateX(0)"},{transform:"translateX(-12%)"}],
    {duration:9000,iterations:Infinity,direction:"alternate",easing:"ease-in-out"});
  return () => motion.cancel();
}
