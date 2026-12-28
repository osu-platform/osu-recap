import React from "react";
import { shortestData, dawnData, weekdayData } from "./records.js";
import { duration, longestDay } from "./longest.js";
import { Longest, dayDuration } from "./Longest.jsx";
import "./records.css";

const short = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const full = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
const format = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", timeZone: "UTC" });
const date = day => format.format(new Date(day));
const plural = new Intl.PluralRules("ru");
const days = n => n + " " + ({ one: "день", few: "дня" }[plural.select(n)] ?? "дней");
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => 1 - (1 - clamp(x)) ** 3;
const span = t => t < 60 ? t + " с" : duration(t);

function story(id, durationMs, share, renderCampus, draw, title) {
  return {
    id, durationMs, share,
    title: title || [share.label, share.value, share.detail].join(" · "),
    scene: time => <>
      {renderCampus(time)}
      <div className={"ogu-record ogu-record-" + id} aria-hidden="true">
        <div className="ogu-record-copy" style={{ opacity: ease(time / 600) }}>
          {draw(time)}
        </div>
      </div>
    </>,
  };
}

export function shortestStory(snapshot, renderCampus) {
  const data = shortestData(snapshot);
  if (!data) return null;
  const previous = longestDay(snapshot);
  const { count, seconds, ranges } = data;
  const longest = previous?.seconds ?? data.longest;
  const title = count > 1 ? "Один из самых коротких дней" : "Самый короткий день";
  const detail = seconds === longest ? days(count) + " по " + span(seconds) : "Самый длинный — " + span(longest);
  const share = { label: title + " в ОГУ", value: span(seconds), detail };
  const stamp = new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(data.day));
  const intervals = ranges.map(([a, b]) => (a || "…") + "–" + (b || "…")).join(" · ");
  const current = { ...data, title, date: stamp[0].toUpperCase() + stamp.slice(1), duration: share.value,
    fact: ranges.length === 1 ? detail : ranges.length <= 6 ? intervals :
      ranges.length + " " + ({ one: "визит", few: "визита" }[plural.select(ranges.length)] ?? "визитов") };
  return {
    id: "shortest", durationMs: 7100, share,
    title: [share.label, current.date, share.value, intervals, detail].join(" · "),
    scene: time => {
      const progress = previous ? clamp((time - 400) / 2100) : 1;
      const shrink = progress * progress * (3 - 2 * progress);
      const day = progress < .5 ? previous : current;
      // Collapse the previous scale before revealing the new day's actual bounds.
      const width = 1 - shrink * (1 - Math.max(.46, Math.sqrt(seconds / longest)));
      const opacity = clamp(Math.abs(progress - .5) * 5);
      return <>
        {renderCampus(time, { sceneDate: data.day, sceneClock: data.start.slice(0, 5) })}
        <div className="ogu-shortest" style={{ "--short-width": width * 84 + "%", "--short-fade": opacity }}>
          <Longest day={day} frame={{ progress: 1, now: day.last }} elapsed={dayDuration} />
        </div>
      </>;
    },
  };
}

export function dawnStory(snapshot, renderCampus) {
  const data = dawnData(snapshot);
  if (!data) return null;
  const { day, clock, lead } = data;
  const label = "Самый ранний вход в ОГУ";
  const detail = lead ? "До первой пары — " + span(lead) : "";
  const share = lead ? { label: "До первой пары", value: span(lead), detail: "В день самого раннего входа" }
    : { label: "В ОГУ", value: days(data.days), detail: "" };
  const campus = time => renderCampus(time, { sceneDate: day, sceneClock: clock });
  return story("dawn", 6800, share, campus, time => {
    const rise = ease((time - 450) / 3100);
    return <>
      <div>{label}</div>
      <strong style={{ opacity: ease((time - 950) / 900) }}>{clock}</strong>
      <small>{date(day)}</small>
      <small style={{ opacity: ease((time - 2450) / 900) }}>{detail}</small>
      <div className="ogu-record-sky" style={{ opacity: rise }} />
    </>;
  }, [label, clock, date(day), detail].filter(Boolean).join(" · "));
}

const names = ids => ids.length === 1 ? full[ids[0]] : ids.map(i => short[i]).join(", ");

export function weekdayStory(snapshot, renderCampus) {
  const data = weekdayData(snapshot);
  if (!data) return null;
  const { frames, totals, leaders, best, next } = data;
  const label = "Больше всего времени в ОГУ";
  const result = (leaders.length > 1 ? "По " : "") + span(best);
  const detail = next.length ? names(next) + " — " + (next.length > 1 ? "по " : "") + span(totals[next[0]]) : "";
  const share = { label, value: names(leaders), detail: result };
  return story("weekday", 8800, share, renderCampus, time => {
    const step = clamp((time - 420) / 4450) * (frames.length - 1);
    const reveal = ease((time - 4870) / 600);
    const current = frames[Math.floor(step)].map((t, i) =>
      t + (frames[Math.ceil(step)][i] - t) * (step % 1));
    const max = Math.max(...current, 1);
    return <>
      <div>{label}</div>
      <b style={{ opacity: reveal }}>{share.value}</b>
      <small style={{ opacity: reveal }}>{result}</small>
      <div className="ogu-record-race">
        {current.map((t, i) => <div key={i} data-first={t === max || undefined}>
          <i style={{ height: 100 * t / best + "%" }} />
          <span>{short[i]}</span>
        </div>)}
      </div>
      <small style={{ opacity: ease((time - 5350) / 550) }}>{detail}</small>
    </>;
  });
}
