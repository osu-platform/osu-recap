import React, { useLayoutEffect, useRef } from "react";
import { ShareCard } from "./ShareCard.jsx";
import { yearPassData, passSummary } from "./yearPass.js";
import { drawFinale, renderFinale } from "./passArt.js";
import "./yearPass.css";

function Finale({ summary, time }) {
  const canvas = useRef(null);
  const paint = useRef(null);
  useLayoutEffect(() => {
    const node = canvas.current;
    const ctx = node.getContext("2d");
    paint.current = () => {
      ctx.clearRect(0, 0, node.width, node.height);
      drawFinale(ctx, node.width, node.height, summary, time);
    };
    paint.current();
  }, [summary, time]);
  useLayoutEffect(() => {
    const node = canvas.current;
    const resize = () => {
      const ratio = Math.min(3, window.devicePixelRatio || 1);
      node.width = Math.round(node.clientWidth * ratio);
      node.height = Math.round(node.clientHeight * ratio);
      paint.current();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <canvas className="year-finale" ref={canvas} />;
}

export function yearPassStory(snapshot, renderCampus) {
  const data = yearPassData(snapshot);
  const summary = passSummary(data, data.options.map(item => item.key));
  return {
    id: "year-pass", finale: true, durationMs: 4400,
    soundData: { hero: !!summary.hero.length, line: !!summary.line,
      grades: summary.rows.some(r => r.key === "grades"), rows: summary.rows.some(r => r.key !== "grades") },
    title: summary.label + " · " + summary.detail,
    sharePanel: close => <ShareCard year={data.year} id="year-pass" close={close}
      options={data.options} fact={selected => passSummary(data, selected)} render={renderFinale} />,
    scene: time => <>
      {renderCampus(time)}
      <Finale summary={summary} time={time} />
    </>,
  };
}
