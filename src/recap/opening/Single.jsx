import React from "react";
import { singleData } from "./single.js";
import "./single.css";

function ease(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}

function Single({ frames, share, time }) {
  const step = Math.max(0, Math.min(frames.length - 1, (time - 1550) / 240));
  const frame = frames[Math.floor(step)];
  const flip = Math.sin(Math.PI * (step % 1));
  const reveal = ease((time - 1550 - 240 * (frames.length - 1)) / 500);
  return <div className="single-view" aria-hidden="true">
    <div className="single-copy" style={{ opacity: ease(time / 450) }}>
      <div>В ОГУ<br />на одну пару</div>
      <div className="single-plan">
        {[-2, -1, 1, 2].map((row, i) => {
          const fall = ease((time - 480 - i * 120) / 690);
          return <div key={row} className="single-row" style={{
            opacity: 1 - fall,
            transform: `translate(${Math.sign(row) * fall * 60}%, ${row * 110 + fall * 360}%) rotate(${row * fall * 19}deg)`,
          }}><i /><i /></div>;
        })}
        <div className="single-ticket" data-range={!frame.clock || undefined}
          style={{ transform: `scaleY(${1 - flip * .13})` }}>
          <span>{frame.day}</span>{frame.clock && <b>{frame.clock}</b>}
        </div>
      </div>
      <strong style={{ opacity: reveal }}>{share.value}</strong>
      <small style={{ opacity: ease(reveal * 2 - 1) }}>{share.detail}</small>
    </div>
  </div>;
}

export function singleStory(snapshot, renderCampus) {
  const data = singleData(snapshot);
  if (!data) return null;
  const share = { value: data.value, label: "В ОГУ на одну пару", detail: data.detail };
  const format = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", timeZone: "UTC" });
  const date = at => format.format(new Date(at.slice(0, 10)));
  const frames = data.days.slice(0, 10).map((day, i) => {
    const at = data.count <= 10 ? day : data.days[Math.round(i * (data.count - 1) / 9)];
    return { day: date(at), clock: at.slice(11, 16) };
  });
  if (data.count > 1) frames.push({ day: date(data.days[0]) + " — " + date(data.days.at(-1)) });
  return {
    id: "single",
    durationMs: 5150 + 240 * (frames.length - 1),
    title: [share.label, share.value, share.detail].filter(Boolean).join(" · "),
    share,
    scene: time => <>
      {renderCampus(time)}
      <Single {...{ frames, share, time }} />
    </>,
  };
}
