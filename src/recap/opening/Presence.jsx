import React from "react";
import { presenceData, subjectPresenceData } from "./presence.js";
import "./presence.css";

function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

const fraction = row => `${row.attended} из ${row.known}`;
const percentage = row => row.attended && !row.percent ? "<1%" : row.percent + "%";
const rule = "Пара засчитывается, если в нужном корпусе прошло не меньше 75% её времени. В какой аудитории ты был, по проходам определить нельзя.";

function details(rows, subjects = false) {
  return {
    label: "Как считали",
    title: "Посещаемость",
    content: <>
      <p>{rule}</p>
      <p>Берём завершённые лекции, практики и лабораторные по твоему расписанию. Пары без надёжных данных в долю не входят.</p>
      {subjects && <p>Для сравнения нужны данные минимум по пяти парам и хотя бы по половине всех пар предмета. При равной доле выше предмет с большим числом посещений.</p>}
      {rows.map(row => <p key={row.subject ?? "all"}>
        {row.subject && <><b>{row.subject}</b><br /></>}
        Всего пар — {row.total}. Без данных — {row.unknown}.<br />
        Засчитано {fraction(row)} с данными ({percentage(row)}).
      </p>)}
    </>,
  };
}

export function presenceStory(snapshot, renderCampus) {
  const row = presenceData(snapshot);
  if (!row) return null;
  const share = {
    label: "Посещаемость по данным проходов",
    value: percentage(row),
    detail: `Засчитано ${fraction(row)} пар с данными`,
  };
  return {
    id: "presence", durationMs: 5900, share,
    soundData: { windows: 20 * row.attended / row.known },
    title: [share.label, share.value, share.detail].join(" · "),
    action: details([row]),
    scene: time => {
      const fill = ease((time - 420) / 2350);
      return <>
        {renderCampus(time)}
        <div className="presence-view" aria-hidden="true">
          <div style={{ opacity: ease(time / 420) }}>Посещаемость</div>
          <strong>{fill === 1 ? share.value : Math.floor(row.percent * fill) + "%"}</strong>
          <div className="presence-windows">
            {Array.from({ length: 20 }, (_, i) =>
              <i key={i} style={{ "--lit": Math.min(1, Math.max(0, 20 * fill * row.attended / row.known - i)) }} />)}
          </div>
          <div style={{ opacity: ease((time - 2400) / 550) }}>
            {fraction(row)}
            <small>пар с данными о проходах</small>
          </div>
        </div>
      </>;
    },
  };
}

export function subjectPresenceStory(snapshot, renderCampus) {
  const rows = subjectPresenceData(snapshot);
  if (!rows) return null;
  const share = {
    label: "Посещаемость по предметам",
    value: fraction(rows[0]),
    detail: "Пар с данными по предмету на первом месте",
  };
  return {
    id: "subject-presence", durationMs: 4900 + rows.length * 800, share,
    title: "Лучшая посещаемость по парам с данными · " +
      rows.map(row => row.subject + " — " + fraction(row)).join(" · "),
    action: details(rows, true),
    scene: time => <>
      {renderCampus(time)}
      <div className="presence-view" aria-hidden="true">
        <div style={{ opacity: ease(time / 450) }}>Где посещаемость<br />выше всего</div>
        <small>По парам с данными о проходах</small>
        <div className="presence-list">
          {rows.map((row, i) => {
            const start = 620 + (rows.length - i - 1) * 680;
            const reveal = ease((time - start) / 540);
            return <div key={row.subject} style={{
              opacity: reveal, transform: `translateY(${(1 - reveal) * 70}%)`,
              "--fill": ease((time - start - 240) / 900) * row.attended / row.known,
            }}>
              <span>{row.subject}</span><b>{percentage(row)}<em>{fraction(row)}</em></b>
            </div>;
          })}
        </div>
      </div>
    </>,
  };
}
