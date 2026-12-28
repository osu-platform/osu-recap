import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { passFrame, seasonPass } from "./seasonPass";
import { StoryPlayer } from "../ui/StoryPlayer";
import { Owl } from "../ui/Artwork";
import { openingData } from "../product/index.ts";
import { mountScene } from "./scene";
import winter from "./winter.webp";
import "./opening.css";

function Campus({ profile, demo, scene, stage }) {
  const view = useRef(null);
  const [fallback, setFallback] = useState(false);

  useLayoutEffect(() => {
    if (fallback) return;
    const canvas = view.current.querySelector("canvas");
    const lost = () => setFallback(true);
    canvas.addEventListener("webglcontextlost", lost);
    try {
      scene.current = mountScene(view.current, profile);
      if (!scene.current) lost();
      else scene.current.render(stage.time, stage.frame);
    } catch {
      lost();
    }
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [profile, fallback, scene, stage]);

  return createPortal(
    <div className="opening" ref={view} data-static={fallback || undefined}>
      {fallback ? <img src={winter} alt="" /> : <canvas />}
      <h1 style={fallback ? {opacity: 1, transform: "none"} : undefined}>
        Твой <strong>{profile.year}</strong><br />в ОГУ
      </h1>
      {!fallback && (
        <svg viewBox="-70 -60 140 120" aria-hidden="true">
          <Owl x={0} y={0} k={1} />
        </svg>
      )}
      {process.env.NODE_ENV !== 'production' && demo && <aside>Демо</aside>}
    </div>, stage.host
  );
}

// StoryPlayer keys its art by story ID. Move the portal host, keeping the
// actual canvas, its context and the cached winter frame attached to Campus.
function Frame({ stage, scene, elapsed, pass }) {
  const slot = useRef(null);
  const frame = pass ? passFrame(pass, elapsed) : null;
  useLayoutEffect(() => {
    const node = slot.current;
    node.appendChild(stage.host);
    return () => stage.host.remove();
  }, [stage]);
  useLayoutEffect(() => {
    stage.time = elapsed;
    stage.frame = frame;
    scene.current?.render(elapsed, frame);
  }, [stage, scene, elapsed, pass]);
  return <>
    <div className="opening-slot" ref={slot} />
    {pass && <div className="season-pass" style={{
      "--month": frame.monthOpacity, "--result": frame.reveal, "--extra": frame.extra,
      "--counter": frame.fade, "--pulse": frame.pulse,
    }}>
      <div className="season-month">{frame.name}</div>
      <div className="season-result">
        <div>{pass.title}</div>
        <strong>{frame.counter}</strong>
        <span>{pass.days}</span>
        {pass.full && <small>{pass.full}</small>}
      </div>
    </div>}
  </>;
}

export function Opening({ snapshot, demo, onClose, paused = false, withTime = true }) {
  const scene = useRef(null);
  const [stage] = useState(() => ({host: document.createElement("div"), time: 0, frame: null}));
  const profile = useMemo(() => openingData(snapshot), [snapshot]);
  const stories = useMemo(() => {
    const pass = withTime && seasonPass(snapshot);
    const ambient = () => scene.current?.startSnow();
    const pages = [{
      id: "opening",
      title: "Твой " + profile.year + " в ОГУ",
      durationMs: 7000,
      startAmbient: ambient,
      scene: (elapsed) => <Frame stage={stage} scene={scene} elapsed={elapsed} />,
    }];
    if (pass) pages.push({
      id: "campus-time",
      title: [pass.title, pass.duration, pass.days, pass.full].filter(Boolean).join(" · "),
      durationMs: pass.durationMs,
      startAmbient: ambient,
      scene: (elapsed) => <Frame stage={stage} scene={scene} elapsed={elapsed} pass={pass} />,
    });
    return pages;
  }, [snapshot, withTime, stage, profile]);
  return <>
    <Campus profile={profile} demo={demo} scene={scene} stage={stage} />
    <StoryPlayer paused={paused} className="opening-player" stories={stories} onClose={onClose} />
  </>;
}
