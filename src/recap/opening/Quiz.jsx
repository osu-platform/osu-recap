import React, { useLayoutEffect, useRef, useState } from "react";
import { studyData } from "./study.js";
import winter from "./winter.webp";
import "./quiz.css";

const leaderStart = 735;
const colors = ["#ffcb57", "#89d5ff", "#78ebb4"];
const duration = 1600;
const reveal = 1350;
function ease(ms, start, length) {
  const t = Math.max(0,Math.min(1,(ms-start)/length));
  return 1-(1-t)**3;
}

// Use the player's clock through the intro. After its final frame the player
// stops ticking, but a choice can still start a short reveal at any time.
function useReveal(time, start, view) {
  const [tail,setTail] = useState(0);
  const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const remaining = start === null ? 0 : reveal - (duration-start);
  useLayoutEffect(() => {
    if (reduced || time < duration || remaining <= 0) return;
    const zones = view.current.closest(".ogu-page")?.querySelector(".ogu-zones");
    let frame, last = performance.now(), elapsed = 0, held = false;
    const tick = now => {
      if (!held && !document.hidden) elapsed += Math.max(0,now-last);
      last = now;
      setTail(Math.min(remaining,elapsed));
      if (elapsed < remaining) frame = requestAnimationFrame(tick);
    };
    const hold = () => { held = true; };
    const resume = () => { held = false; last = performance.now(); };
    const visibility = () => { last = performance.now(); };
    zones?.addEventListener("gotpointercapture",hold);
    zones?.addEventListener("lostpointercapture",resume);
    document.addEventListener("visibilitychange",visibility);
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      zones?.removeEventListener("gotpointercapture",hold);
      zones?.removeEventListener("lostpointercapture",resume);
      document.removeEventListener("visibilitychange",visibility);
    };
  },[remaining,time,reduced,view]);
  return reduced ? reveal : time - (start ?? time) + tail;
}
const plural = new Intl.PluralRules("ru");
function quantity(n, one, few, many) {
  return n + " " + ({one, few}[plural.select(n)] ?? many);
}

function shuffle(items) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

// Fold the three rows from 07 into one ribbon, independent of subject counts.
function Ribbon({rows, time}) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const ctx = ref.current.getContext("2d");
    ctx.setTransform(3,0,0,3,0,0);
    ctx.clearRect(0,0,320,216);
    const pitch = Math.min(48,318 / Math.max(...rows.map(r => r.count)));
    rows.forEach(({count}, type) => {
      for (let i = 0; i < count; i++) {
        const p = Math.min(1, Math.max(0,(time - i/count*280 - type*65)/740));
        const t = p*p*(3-2*p);
        const x = i*pitch*(1-t) + (85 + 50*type + i*46/count)*t;
        const y = (36+72*type)*(1-t) + 4*t;
        const w = pitch*.91*(1-t) + 46/count*t;
        const h = 18-12*t;
        ctx.fillStyle = colors[type];
        ctx.fillRect(x,y,w,h+2);
        ctx.fillStyle = "#06183566";
        ctx.fillRect(x,y+h,w,2);
      }
    });
  },[rows,time]);
  return <canvas aria-hidden="true" ref={ref} width="960" height="648"/>;
}

function Result({data, answer, ms}) {
  const {ranking, unknown, canGuess} = data;
  const first = ranking[0];
  const single = ranking.length === 1;
  const uncertain = unknown > 0 && !canGuess;
  const selected = ranking.findIndex(r => r.name === answer);
  let note = selected > 0 ? "Твой ответ" : "";
  if (selected >= 0 && canGuess && !unknown) {
    const gap = first.count - ranking[selected === 0 ? 1 : selected].count;
    note = (selected === 0 ? "Отрыв — " : "Твой ответ · до лидера ") +
      quantity(gap,"пара","пары","пар").replace(" ","\u00a0");
  }
  const visible = ranking.slice(0,5);
  if (selected >= 5) visible.push(ranking[selected]);
  const extra = ranking.slice(5).filter(r => r.count === ranking[4].count && r.name !== answer).length;
  const heading = uncertain ? "Пары по предметам" : single ? "Один предмет" :
    !canGuess ? "Делят первое место" : selected === 0 ? "Верно!" : "Больше всего пар";
  return <>
    <h2 style={{opacity:ease(ms, single || uncertain ? 0 : 810,360)}}>{heading}</h2>
    <ol>
      {visible.map(({name,count},i) => {
        const place = ranking.findIndex(r => r.count === count) + 1;
        const leader = !uncertain && !single && place === 1;
        const chosen = name === answer;
        const start = leader ? leaderStart : 130 + (visible.length-1-i)*78;
        const appear = ease(ms,start,310);
        const grow = ease(ms,start,leader ? 615 : 540);
        const move = 1-ease(ms,65,480);
        return <li key={name} data-first={leader} data-chosen={chosen}
          style={{
            opacity:chosen ? 1 : appear,
            "--move":chosen ? move : 0,
            "--gold":leader ? ease(ms,900,450) : 0,
            "--bar":single ? 0 : grow*count/first.count,
            "--show":appear,
          }}>
          <span>{single || uncertain ? "" : place}</span>
          <div>
            <em>{name}</em>
            {chosen && note && <small style={{
              visibility:ms < leaderStart ? "hidden" : "visible",
              opacity:ease(ms,leaderStart,310),
            }}>{note}</small>}
          </div>
          {!single && <b style={{minWidth:(String(count).length + .2)+"ch"}}>
            <i aria-hidden="true">{Math.round(count*grow)}</i>
            <span className="ogu-announcement">{count}</span>
          </b>}
        </li>;
      })}
    </ol>
    {extra > 0 && <p style={{opacity:ease(ms,650,300)}}>Ещё {quantity(extra,"предмет","предмета","предметов")} — {quantity(ranking[4].count,"пара","пары","пар")}</p>}
    {unknown > 0 && <p style={{opacity:ease(ms,650,300)}}>{quantity(unknown,"пара","пары","пар")} без названия предмета</p>}
  </>;
}

function Quiz({data,time}) {
  const [choices] = useState(() => shuffle([data.ranking[0], ...shuffle(data.ranking.slice(1)).slice(0,3)]));
  const [choice,choose] = useState(null);
  const answer = choice?.name ?? null;
  const asking = data.canGuess && answer === null;
  const view = useRef(null);
  const ms = useReveal(time,data.canGuess ? choice?.time ?? null : 0,view);
  useLayoutEffect(() => {
    if (choice) view.current?.dispatchEvent(new CustomEvent("ogu-quiz-reveal", { bubbles: true, detail: ms }));
  }, [choice, ms]);
  useLayoutEffect(() => {
    const el = view.current;
    const measure = () => el.classList.toggle("quiz-scroll",el.scrollHeight > el.clientHeight);
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(el.firstElementChild);
    measure();
    el.scrollTop = 0;
    const row = el.querySelector("li[data-chosen=true]");
    if (row && choice?.from) {
      const target = row.querySelector("em").getBoundingClientRect();
      row.style.setProperty("--dx",choice.from.left-target.left+"px");
      row.style.setProperty("--dy",choice.from.top-target.top+"px");
    }
    if (answer !== null) el.focus({preventScroll:true});
    return () => observer.disconnect();
  },[choice]);
  return <div className="quiz">
    <Ribbon rows={data.rows} time={asking ? Math.min(1150,time*3) : 1150}/>
    <div className="quiz-view" ref={view} tabIndex={-1} aria-live="polite" aria-atomic="true">
      <div>
        <div className="quiz-caption">{
          asking || data.ranking.length === 1 ? "По расписанию" : "Число пар по расписанию"}</div>
        {asking ? <>
          <h2 style={{transform:"translateY("+(-10*(1-ease(time,0,500)))+"px)"}}>По какому предмету было больше всего пар?</h2>
          {choices.map(({name},i) => <button type="button" key={name}
            style={{"--enter":1-ease(time,120+i*105,470)}}
            onClick={e => choose({name,time,from:e.currentTarget.querySelector("em").getBoundingClientRect()})}>
            <span aria-hidden="true">{"АБВГ"[i]}</span><em>{name}</em>
          </button>)}
          <button type="button" className="quiz-show" onClick={() => choose({name:"",time})}>Показать ответ</button>
        </> : <Result {...{data,answer,ms}}/>}
      </div>
    </div>
  </div>;
}

export function quizStory(snapshot,renderCampus) {
  const data = studyData(snapshot);
  if (!data?.ranking.length) return null;
  // studyData folds case for grouping. Restore only spelling, never counts or order.
  const spelling = new Map();
  for (const fact of snapshot.facts) {
    if (fact.kind !== "lesson") continue;
    const name = fact.subject?.trim();
    if (name) spelling.set(name.toLowerCase(),name[0].toUpperCase()+name.slice(1));
  }
  data.ranking = data.ranking.map(({name,count}) => ({
    name:spelling.get(name.toLowerCase()) ?? name, count,
  }));
  const key = JSON.stringify([data.ranking,data.unknown]);
  return {
    id:"quiz", interactive:true, durationMs:duration, title:"Предметы в расписании",
    scene:time => <>
      <div aria-hidden="true" className="quiz-campus">
        {renderCampus ? renderCampus(time) : <img alt="" src={winter}/>}
      </div>
      <Quiz key={key} {...{data,time}}/>
    </>,
  };
}
