import React from "react";
import { gapData } from "./gap.js";
import "./gap.css";

function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

function duration(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return rest + " мин";
  return hours + " ч" + (rest ? " " + rest + " мин" : "");
}

function Gap({ data, day, summary, time }) {
  const spread = ease((time - 950) / 3450);
  const minutes = Math.round(data.minutes * spread);
  const longest = Math.max(data.before.length, data.after.length);
  const inset = (1 - spread) * 13;
  return <div className="gap-view" aria-hidden="true">
    <div className="gap-copy" style={{ opacity: ease(time / 550) }}>
      <div className="gap-heading">Твоё самое<br />длинное окно</div>
      <div className="gap-day">{day}</div>
      <strong style={{ opacity: ease((time - 550) / 500) }}>{duration(minutes)}</strong>
      <div className="gap-interval" style={{ opacity: ease((time - 400) / 500) }}>
        <div className="gap-bracket" style={{ width: (24 + 26 * spread) + "%" }} />
        {[[data.from, data.before], [data.to, data.after]].map(([clock, subject], i) =>
          <div className="gap-side" key={clock}
            style={{ transform: `translateX(${(i ? -1 : 1) * inset * 2}%)` }}>
            <time>{clock}</time>
            <div className="gap-subject" data-long={longest > 30 || undefined}
              style={{ opacity: ease((time - 3300 - i * 350) / 750) }}>
              {subject}
            </div>
          </div>
        )}
      </div>
      {summary && <div className="gap-summary" style={{ opacity: ease((time - 4700) / 750) }}>
        {summary}
      </div>}
    </div>
  </div>;
}

export function gapStory(snapshot, renderCampus) {
  const data = gapData(snapshot);
  if (!data) return null;
  const day = new Date(data.date).toLocaleDateString("ru", {
    day: "numeric", month: "long", timeZone: "UTC",
  });
  const word = { one: "окно", few: "окна" }[new Intl.PluralRules("ru").select(data.count)] ?? "окон";
  const summary = data.count > 1 ? `Всего ${data.count} ${word} · ${duration(data.total)}` : "";
  return {
    id: "gap",
    durationMs: summary ? 7000 : 6100,
    title: ["Твоё самое длинное окно", day, duration(data.minutes),
      data.before + " до " + data.from, data.after + " с " + data.to, summary].filter(Boolean).join(" · "),
    scene: time => <>
      {renderCampus(time)}
      <Gap {...{ data, day, summary, time }} />
    </>,
  };
}
