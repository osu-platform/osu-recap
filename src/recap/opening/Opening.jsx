import { campusFrame, previewOrder } from "./direction.js";
import { gapData } from "./gap.js";
import { singleData } from "./single.js";
import { longestDay } from "./longest.js";
import { rhythmStory } from "./Rhythm.jsx";
import { studyStory } from "./Study.jsx";
import { quizStory } from "./Quiz.jsx";
import { teachersStory } from "./Teachers.jsx";
import { gapStory } from "./Gap.jsx";
import { streakStory } from "./Streak.jsx";
import { earlyStory } from "./Early.jsx";
import { gradesStory } from "./Grades.jsx";
import { singleStory } from "./Single.jsx";
import { shortestStory, dawnStory, weekdayStory } from "./Records.jsx";
import { crossingStory, sportStory } from "./CampusExtras.jsx";
import { presenceStory, subjectPresenceStory } from "./Presence.jsx";
import { yearPassStory } from "./YearPass.jsx";
import { Longest, dayDuration, recordFrame, drift } from "./Longest.jsx";
import { entrances, entriesText } from "./entries";
import { mapFrame } from "./entryMap";
import { EntryScene } from "./EntryScene";
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { campusTimeline, passFrame, seasonPass } from "./seasonPass";
import { StoryPlayer } from "../ui/StoryPlayer";
import { ShareCard } from "./ShareCard";
import { shareFact } from "./shareFact.js";
import { Owl } from "../ui/Artwork";
import { openingData } from "../product/index.ts";
import { mountScene } from "./scene";
import winter from "./winter.webp";
import snow from "./snow.webp";
import thaw from "./thaw.webp";
import spring from "./spring.webp";
import summer from "./summer.webp";
import autumn from "./autumn.webp";
import "./opening.css";

const winterView = { previous: 11, month: 11, blend: 1, flight: 0, fade: 1, open: 1, end: true };

const backgrounds = [snow, snow, thaw, spring, spring, summer, summer, summer, autumn, autumn, thaw, snow];

function Campus({ profile, demo, scene, stage, fallback, setFallback }) {
  const view = useRef(null);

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
function CampusSlot({ stage, concealed = false }) {
  const slot = useRef(null);
  useLayoutEffect(() => {
    const node = slot.current;
    node.appendChild(stage.host);
    if (document.activeElement === document.body) {
      node.closest(".opening-player")?.focus({ preventScroll: true });
    }
    return () => stage.host.remove();
  }, [stage]);
  // Keep the observed canvas sized even when a story paints its own sky.
  return <div className="opening-slot" ref={slot} style={concealed ? {visibility:"hidden"} : undefined} />;
}

function Frame({ stage, scene, elapsed, pass, fallback, data, gate = false, duration, day, backdrop }) {
  const pins = useRef(null);
  const frame = day ? recordFrame(day,data,elapsed) : data ? mapFrame(data, elapsed, gate, duration) : pass ? passFrame(pass, elapsed) : backdrop;
  useLayoutEffect(() => {
    if (data && !day) frame.pins = pins.current;
    stage.time = elapsed;
    stage.frame = frame;
    if (fallback) {
      const image = stage.host.querySelector(".opening > img");
      const src = frame?.sceneDate ? backgrounds[frame.month] : winter;
      if (image && image.getAttribute("src") !== src) image.src = src;
    }
    scene.current?.render(elapsed, frame);
  }, [stage, scene, elapsed, pass, data, gate, duration, fallback, day, backdrop]);
  return <>
    <CampusSlot stage={stage} />
    {day && <Longest {...{day, frame, elapsed}} entrances={data} still={fallback && backgrounds[day.month]} />}
    {data && !day && <EntryScene {...{frame, pins, elapsed, fallback, gate}} />}
    {pass && <div className="season-pass" style={{
      "--month": frame.monthOpacity, "--result": frame.reveal, "--extra": frame.extra,
      "--counter": frame.fade, "--pulse": frame.pulse,
    }}>
      {fallback && <div className="season-stills" aria-hidden="true">
        {[snow, thaw, spring, summer, autumn].map(src => (
          <img key={src} src={src} alt="" style={{
            zIndex: src === backgrounds[frame.previous] ? 1 : 2,
            opacity: src === backgrounds[frame.previous] ? 1 :
              src === backgrounds[frame.month] ? frame.blend : 0,
          }} />
        ))}
      </div>}
      <div className="season-month">{frame.name}</div>
      <div className="season-result">
        <div>{pass.title}</div>
        <strong>{frame.counter}</strong>
        <span>{pass.days}</span>
        {pass.full && <small>{pass.full}</small>}
        {pass.autumn && <small className="season-autumn">{pass.autumn}</small>}
      </div>
    </div>}
  </>;
}

export function Opening({ snapshot, demo, onClose, paused = false, withTime = true }) {
  const scene = useRef(null);
  const [fallback, setFallback] = useState(false);
  const [stage] = useState(() => ({host: document.createElement("div"), time: 0, frame: null}));
  const profile = useMemo(() => openingData(snapshot), [snapshot]);
  const stories = useMemo(() => {
    const timeline = withTime && campusTimeline(snapshot);
    const pass = withTime && seasonPass(snapshot,timeline);
    const ambient = () => scene.current?.startSnow();
    const pages = [{
      id: "opening",
      soundData: { count: fallback ? 0 : profile.visited.filter(n => [1,2,3,4,6,17,20].includes(n)).length, fallback },
      title: "Твой " + profile.year + " в ОГУ",
      durationMs: 7000,
      startAmbient: ambient,
      scene: (elapsed) => <Frame stage={stage} scene={scene} elapsed={elapsed} />,
    }];
    if (pass) pages.push({
      id: "campus-time",
      title: [pass.title, pass.duration, pass.days, pass.full, pass.autumn].filter(Boolean).join(" · "),
      durationMs: pass.durationMs,
      startAmbient: ambient,
      scene: (elapsed) => <Frame stage={stage} scene={scene} elapsed={elapsed} pass={pass} fallback={fallback} />,
    });
    const data = withTime && entrances(snapshot);
    if (data) {
      const duration = 6400;
      pages.push({
        id: "entrances",
        title: entriesText(data.total) + " в ОГУ. " + data.rows.map(r => r.label + " — " + r.count).join(", "),
        durationMs: duration,
        startAmbient: ambient,
        scene: elapsed => <Frame {...{stage, scene, elapsed, data, fallback, duration}} />,
      });
    }
    if (data?.gate) {
      const duration = 5300;
      const {label, gate, count} = data.gate;
      pages.push({
        id: "familiar-gate",
        title: label + " · Турникет № " + gate + " · " + entriesText(count),
        durationMs: duration,
        startAmbient: ambient,
        scene: elapsed => <Frame {...{stage, scene, elapsed, data, fallback, duration}} gate />,
      });
    }
    const day = withTime && longestDay(snapshot,timeline);
    if (day) pages.push({
      id:"longest-day",
      title:[day.title,day.date,day.duration,day.start,day.end,day.fact].filter(Boolean).join(" · "),
      durationMs:dayDuration,
      startAmbient:() => drift(stage),
      scene:elapsed => <Frame {...{stage,scene,elapsed,day,data,fallback}} />,
    });
    if (withTime) {
      const rhythm = rhythmStory(snapshot);
      if (rhythm) pages.push({
        ...rhythm,
        scene: elapsed => <><CampusSlot stage={stage} concealed />{rhythm.scene(elapsed)}</>,
      });
      function addStory(createStory) {
        let eventAt;
        // Factories defer rendering until StoryPlayer selects their page.
        const story = createStory(snapshot, (elapsed, backdrop) =>
          <Frame {...{stage, scene, elapsed, fallback}}
            backdrop={campusFrame(story, elapsed, winterView, backdrop ?? eventAt?.(elapsed))} />);
        if (story) {
          if (story.id === "gap") {
            const gap = gapData(snapshot);
            if (gap) eventAt = () => ({ sceneDate: gap.date, sceneClock: gap.from });
          }
          if (story.id === "single") {
            const dates = singleData(snapshot)?.days;
            // Match the ten sampled tickets in Single, holding the final date on the summary.
            if (dates?.length) eventAt = elapsed => {
              const step = Math.max(0, Math.min(9, Math.floor((elapsed - 1550) / 240)));
              const at = dates.length > 10 ? dates[Math.round(step * (dates.length - 1) / 9)]
                : dates[Math.min(step, dates.length - 1)];
              return { sceneDate: at.slice(0, 10), sceneClock: at.slice(11, 16) };
            };
          }
          pages.push({ startAmbient: ambient, ...story });
        }
      }
      [
        crossingStory, shortestStory, weekdayStory, dawnStory, earlyStory, studyStory,
        quizStory, teachersStory, sportStory, singleStory, gapStory, presenceStory,
        subjectPresenceStory, streakStory, gradesStory, yearPassStory,
      ].forEach(addStory);
    }
    const source = { snapshot, pass, data, day, year: profile.year };
    return previewOrder(pages).map(story => ({
      ...story,
      soundFrame: () => {
        const frame = stage.frame;
        const clock = story.id === "campus-time";
        const pins = story.id === "entrances";
        return {
          ...story.soundData,
          month: story.id === "rhythm" ? 11 : frame?.month,
          blend: frame?.blend, previous: frame?.previous,
          pins: pins ? Array.from(frame?.reveal?.values() ?? []) : undefined,
          value: clock ? Math.floor(pass.total * Math.min(1, stage.time / pass.travel) / 60) : undefined,
          total: clock ? Math.floor(pass.total / 60) : undefined,
        };
      },
      sharePanel: story.sharePanel ?? (close => <ShareCard year={profile.year} id={story.id}
        fact={() => shareFact(story, source)} close={close} />),
    }));
  }, [snapshot, withTime, stage, profile, fallback]);
  return <>
    <StoryPlayer paused={paused} className="opening-player" stories={stories} onClose={onClose} />
    {/* Attach the slot before WebGL measures the portal on its first draw. */}
    <Campus profile={profile} demo={demo} scene={scene} stage={stage} fallback={fallback} setFallback={setFallback} />
  </>;
}
