import React from "react";
import { smooth } from "./entryMap";
import { crossingData, sportData } from "./campusExtras.js";
import "./campusExtras.css";

const plural = new Intl.PluralRules("ru");
const amount = (n, forms) => n + " " + (forms[plural.select(n)] ?? forms.many);
const label = id => id === "ФОЗ" ? id : "Корпус № " + id;
const pairs = n => amount(n, { one: "пара", few: "пары", many: "пар" });

export function crossingStory(snapshot, renderCampus) {
  const data = crossingData(snapshot);
  if (!data) return null;
  const { from, to, count } = data;
  const durationMs = 7400;
  const share = {
    value: amount(count, { one: "раз", few: "раза", many: "раз" }),
    label: "Вход и выход в разных корпусах",
    detail: data.tied ? "Одно из самых частых сочетаний" : "Самое частое сочетание",
  };
  return {
    id: "crossing", durationMs, share,
    title: `Вход — ${label(from)} · Выход — ${label(to)} · Так было ${share.value}`,
    scene(time) {
      const enter = smooth((time - 1950) / 550);
      const leave = smooth((time - 3150) / 550);
      const result = smooth((time - 3900) / 700);
      const frame = {
        previous: 11, month: 11, blend: 1, fade: 1, flight: 1, end: time >= durationMs,
        data, open: smooth(time / 2100), close: 0, labels: enter,
        reveal: new Map([[from, enter], [to, leave]]),
      };
      // Mount the roof anchors before Frame projects them in its layout effect.
      return <>
        <div className="cx-pins" aria-hidden="true" ref={node => { frame.pins = node; }}>
          {[from, to].map((id, i) => <i key={id} data-id={id}
            style={{ opacity: frame.reveal.get(id) }}>{i + 1}</i>)}
        </div>
        {renderCampus(time, frame)}
        <div className="cx-view" aria-hidden="true">
          <div style={{ opacity: smooth(time / 480) }}>Вход и выход</div>
          <div className="cx-pair">
            <span style={{ opacity: enter }}>① Вход<br />{label(from)}</span>
            <span style={{ opacity: leave }}>② Выход<br />{label(to)}</span>
          </div>
          <div className="cx-result" style={{ opacity: result }}>
            Так было <strong>{share.value}</strong>
          </div>
        </div>
      </>;
    },
  };
}

function Stadium({ time, count }) {
  const lap = smooth((time - 750) / 3150);
  return <svg className="cx-track" viewBox="0 0 320 178"
    style={{ opacity: smooth(time / 600) }}>
    <rect x="14" y="19" width="292" height="152" rx="76" fill="#6996c6" />
    <rect x="14" y="10" width="292" height="152" rx="76" fill="#f3fbff" />
    <rect x="20" y="16" width="280" height="140" rx="70" fill="#c74c38" />
    {[0, 1, 2, 3].map(i => {
      const r = 66 - 9 * i;
      const oval = radius => `M160 ${86-radius} H230 a${radius} ${radius} 0 0 1 0 ${2*radius} H90 a${radius} ${radius} 0 0 1 0 ${-2*radius} Z`;
      return <g key={i}>
        <path d={oval(r)} fill={i === 3 ? "#124963" : "none"} stroke="#ffe5cf" />
        {i < 3 && <path d={oval(r - 4.5)} pathLength="100" fill="none"
          stroke={["#ffda51", "#fff", "#89edff"][i]} strokeWidth="6"
          strokeDasharray="2 98" strokeDashoffset={-100 * smooth(lap * (1.3 - i * .15))} />}
      </g>;
    })}
    <text x="160" y="96" textAnchor="middle" fill="white" fontSize={count >= 100 ? 25 : 30} fontWeight="800">
      {pairs(Math.round(count * lap))}
    </text>
  </svg>;
}

export function sportStory(snapshot, renderCampus) {
  const data = sportData(snapshot);
  if (!data) return null;
  const { count, places } = data;
  const share = {
    value: pairs(count),
    label: "Физкультура", detail: "По расписанию",
  };
  return {
    id: "sport", durationMs: 6900, share,
    title: [share.label, share.value, share.detail].join(" · "),
    scene: time => <>
      {renderCampus(time)}
      <div className="cx-view cx-sport" aria-hidden="true">
        <div>Физкультура</div>
        <small>По расписанию</small>
        <Stadium time={time} count={count} />
        {places.map(([name, n], i) => {
          const t = smooth((time - 3800 - i * 230) / 460);
          return <small className="cx-place" key={name}
            style={{ opacity: t, transform: `translateY(${12 * (1 - t)}px)` }}>
            {name}<b>{n}</b>
          </small>;
        })}
      </div>
    </>,
  };
}
