import React from "react";
import { attendanceSummary, streakData } from "./attendance.js";
import { smooth } from "./entryMap";
import "./streak.css";

const plural = new Intl.PluralRules("ru");
const pairs = n => n + " " + ({ one: "пара", few: "пары" }[plural.select(n)] ?? "пар") + " подряд";
const days = n => "за " + n + " " + ({ one: "учебный день", few: "учебных дня" }[plural.select(n)] ?? "учебных дней");

function details({ total, known, attended }) {
  if (!known) return undefined;
  const percent = (attended / known).toLocaleString("ru", { style: "percent", maximumFractionDigits: 1 });
  return {
    label: "Подробнее",
    title: "Посещаемость",
    content: <>
      <dl>
        <div><dt>Посещено</dt><dd>{attended} из {known} ({percent})</dd></div>
        <div><dt>Пар без данных</dt><dd>{total - known}</dd></div>
      </dl>
      <p>Долю считаем только по парам с данными. Пара засчитывается, если журнал фиксирует пребывание в нужном корпусе не менее 75% времени занятия.</p>
      <p>Это оценка. Журнал не подтверждает присутствие в аудитории.</p>
    </>,
  };
}

// Long runs retrace the arc in balanced groups, keeping each new star distinct.
function constellation(count) {
  const groups = Math.ceil(count / 20);
  return Array.from({ length: groups }, (_, g) => {
    const start = Math.floor(g * count / groups);
    const size = Math.floor((g + 1) * count / groups) - start;
    const points = Array.from({ length: size }, (_, i) => {
      const u = size === 1 ? 0 : (2 * i / (size - 1) - 1) * Math.min(1, (size + 1) / 7);
      return [180 + 157 * u, 24 + 59 * u * u + (i % 2 ? 5 : 0)];
    });
    return { start, points };
  });
}

function Stars({ groups, value, time, step }) {
  const { start, points } = groups.find(g => value <= g.start + g.points.length);
  const lit = value - start;
  const radius = Math.min(14, 127 / points.length);
  return <svg viewBox="0 0 360 110" aria-hidden="true">
    <polyline points={points.slice(0, lit).join(" ")} fill="none" stroke="#ffda87" strokeOpacity=".75" />
    {points.slice(0, lit).map(([x, y], i) => {
      const pulse = 1 - smooth((time - 600 - (start + i) * step) / 420);
      const scale = radius * (1 + pulse * .55) * (i % 3 === 1 ? .78 : 1);
      return <g key={i} transform={`translate(${x} ${y}) scale(${scale})`}>
        <circle r="1.45" fill="#ffb535" opacity={.09 + .2 * pulse} />
        <path fill="#ffce60" d="M0 -1.15 .32 -.32 1 0 .32 .32 0 1.15 -.32 .32 -1 0 -.32 -.32Z" />
        <circle r=".24" fill="#fff7cd" />
      </g>;
    })}
  </svg>;
}

export function streakStory(snapshot, renderCampus) {
  const data = streakData(snapshot);
  if (!data) return null;
  const { count, from, to } = data;
  const range = new Intl.DateTimeFormat("ru", {
    day: "numeric", month: "long", timeZone: "UTC",
  }).formatRange(new Date(from), new Date(to));
  const groups = constellation(count);
  const step = Math.min(520, 4250 / Math.max(1, count - 1));
  const finish = 600 + (count - 1) * step;
  const durationMs = finish + 2200;
  return {
    soundData: { count },
    id: "streak",
    durationMs,
    title: `Серия посещений · ${pairs(count)} ${days(data.days)} · ${range}`,
    action: details(attendanceSummary(snapshot)),
    scene: time => {
      const value = Math.max(0, Math.min(count, 1 + Math.floor((time - 600) / step)));
      const drift = smooth(time / durationMs);
      return <>
        {renderCampus(time, {
          previous: 11, month: 11, blend: 1, flight: 0, fade: 1, open: 1, end: time >= durationMs,
          camera: () => [-185 + 65 * drift, 110, 560 - 35 * drift, .34 - .1 * drift, -.29],
        })}
        <div className="streak-view" aria-hidden="true">
          <div className="streak-copy" data-long={count >= 100 || undefined}>
            <em>Серия посещений</em>
            <Stars {...{ groups, value, time, step }} />
            <strong style={{ opacity: smooth((time - 580) / 260) }}>{pairs(value)}</strong>
            <div style={{ opacity: smooth((time - finish - 120) / 510) }}>
              {days(data.days)}
              <span>{range}</span>
            </div>
          </div>
        </div>
      </>;
    },
  };
}
