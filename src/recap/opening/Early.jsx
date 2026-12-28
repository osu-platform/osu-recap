import React from "react";
import { stamp } from "../core/time.ts";
import { earlyData } from "./attendance.js";
import { daylight } from "./daylight.js";
import { smooth } from "./entryMap";
import { months } from "./months.js";
import "./early.css";

const heading = "Первые пары в 08:00";

const plural = new Intl.PluralRules("ru");
const dayCount = n => n + " " + ({ one: "день", few: "дня" }[plural.select(n)] ?? "дней");

function firstStart({ variant, times, frequency, days, afternoon, later }) {
  const tied = times.length > 1;
  const clock = times[0];
  const common = tied ? (frequency === 1 ? "Например" : "В числе самых частых") : "Чаще всего";
  if (variant === "afternoon") return {
    title: "После обеда", value: dayCount(afternoon) + " из " + days,
    label: "Занятия начинались в 13:00 или позже",
    note: common + " — " + clock,
  };
  if (variant === "rare") return {
    title: "Начало занятий", value: dayCount(later) + " из " + days,
    label: "Первая пара была позже 08:00",
  };
  return {
    title: variant === "none" ? "Ни одной пары в 08:00" : "Начало учебного дня",
    value: clock,
    label: common + " · " + dayCount(frequency),
    note: times.length === 2 ? "Столько же в " + times[1] : undefined,
  };
}

function details({ total, known, attended, onTime, variant }) {
  if (!known && !(total && variant !== "early")) return undefined;
  return {
    label: "Подробнее",
    title: heading,
    content: <>
      {known ? <dl>
        <div><dt>В расписании</dt><dd>{total}</dd></div>
        <div><dt>Можно оценить</dt><dd>{known}</dd></div>
        <div><dt>Посещено</dt><dd>{attended} из {known}</dd></div>
        {attended > 0 && <div><dt>В корпусе к 08:00</dt><dd>{onTime} из {attended}</dd></div>}
      </dl> : <p>В расписании — {dayCount(total)} с началом в 08:00.</p>}
      {known > 0 && <>
        <p>Пару засчитываем, если журнал показывает пребывание в нужном корпусе не менее 75% времени занятия.</p>
        <p>Это оценка по корпусу. Журнал не подтверждает присутствие в аудитории.</p>
      </>}
    </>,
  };
}

// Illustrative sunrise. Keep the light continuous while the foliage changes.
function lighting(progress, season, dusk) {
  const day = "2026-03-20";
  const hour = dusk ? 19 + progress * .8 : 7 + progress;
  const light = daylight(day, stamp(day) + hour * 3600);
  for (const i of [0, 1, 2, 3, 4, 5, 12, 15, 16]) {
    light.v[i] = months[4][i] + (months[9][i] - months[4][i]) * season;
  }
  return light;
}

function Figure({ value, label, opacity, offset }) {
  return <div className="early-figure" style={{
    opacity, transform: `translateX(${offset}%) translateY(${(1 - opacity) * 12}px)`,
  }}>
    <strong>{value}</strong>
    {label}
  </div>;
}

export function earlyStory(snapshot, renderCampus) {
  const data = earlyData(snapshot);
  if (!data) return null;
  const { compare, total, spring, autumn, variant } = data;
  const start = variant === "early" ? null : firstStart(data);
  const digits = String(compare ? Math.max(spring, autumn) : total).length;
  const durationMs = start ? 5200 : compare ? 6500 : 4400;
  const glow = React.createRef();
  return {
    id: "early", durationMs,
    share: start ? {
      value: start.value,
      label: variant === "rare" || variant === "afternoon" ? "Начало занятий" : "Начало занятий по расписанию",
      detail: variant === "rare" ? "Позже восьми утра"
        : variant === "afternoon" ? "С часу дня или позже" : start.label,
    } : {
      value: total + " " + ({ one: "пара", few: "пары" }[plural.select(total)] ?? "пар"),
      label: "К восьми утра", detail: "По расписанию",
    },
    action: details(data),
    title: start ? [start.title, start.value, start.label, start.note].filter(Boolean).join(" · ")
      : heading + (compare ? ` · Весной — ${spring} · Осенью — ${autumn}` : ` · ${total}`),
    startAmbient() {
      const motion = glow.current?.animate([{ transform: "translateX(0)" }, { transform: "translateX(-22%)" }],
        { duration: 7500, iterations: Infinity, direction: "alternate", easing: "ease-in-out" });
      return () => motion?.cancel();
    },
    scene: time => {
      const rise = smooth(time / durationMs);
      const spread = smooth((time - 2000) / 1100);
      const season = compare ? smooth((time - 1600) / 2900) : Number(autumn > 0);
      const first = smooth((time - 500) / 900);
      return <>
        {renderCampus(time, {
          flight: 0, fade: 1, open: 1, move: 1, end: time >= durationMs,
          light: lighting(rise, season, variant === "afternoon"),
        })}
        <div className="early" aria-hidden="true">
          <div className="early-glow" ref={glow} style={{ opacity: rise }} />
          <div className="early-heading" style={{ opacity: smooth(time / 500) }}>{start?.title ?? heading}</div>
          {start ? <div className="early-start" style={{ opacity: first }}>
            <strong style={{ "--length": start.value.length }}>{start.value}</strong>
            <div>{start.label}</div>
            {start.note && <div style={{ opacity: smooth((time - 1700) / 800) }}>{start.note}</div>}
          </div> : <div className="early-counts" style={{ "--digits": digits }}>
            {compare ? <>
              <Figure value={spring} label="Весной" opacity={first} offset={50 * (1 - spread)} />
              <Figure value={autumn} label="Осенью" opacity={smooth((time - 2850) / 950)} offset={0} />
            </> : <Figure value={total} opacity={first} offset={0} />}
          </div>}
        </div>
      </>;
    },
  };
}
