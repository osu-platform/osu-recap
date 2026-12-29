import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { enableSound, motion, type Foley, type Frame, type SceneData } from './sound.ts';

interface Props extends Frame {
  blocked: boolean;
  still: boolean;
  ended: boolean;
  readFrame?: () => SceneData;
}

export function StorySound({ blocked, still, ended, readFrame, ...scene }: Props) {
  const button = useRef<HTMLButtonElement>(null);
  const audio = useRef<Foley | null>(null);
  const previous = useRef<Frame>(scene);
  const [enabled, setEnabled] = useState(true);
  const toggle = () => setEnabled(value => !value);

  useLayoutEffect(() => {
    if (!enabled) return;
    const disable = enableSound(document, audio);
    const stop = () => audio.current?.stop();
    const restore = () => {
      if (!document.hidden && !paused.current) audio.current?.frame(previous.current, idle.current);
    };
    const visibility = () => document.hidden ? stop() : restore();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', restore);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', stop);
      window.removeEventListener('pageshow', restore);
      disable();
    };
  }, [enabled]);

  const idle = useRef(ended || still);
  const paused = useRef(blocked);
  useLayoutEffect(() => {
    paused.current = blocked;
    idle.current = ended || still;
    if (blocked) audio.current?.stop();
  }, [blocked, ended, still]);

  useLayoutEffect(() => {
    if (scene.id !== 'quiz' || blocked || still || !enabled) return;
    const root = button.current?.closest('.ogu-reader');
    let elapsed = 0;
    const reveal = (event: Event) => {
      const ms = (event as CustomEvent<number>).detail;
      const frame = { id: 'quiz-answer', duration: 1350, elapsed: ms };
      const pulse = motion({ ...frame, elapsed }, frame);
      elapsed = ms;
      if (pulse && !document.hidden) audio.current?.play(pulse);
    };
    root?.addEventListener('ogu-quiz-reveal', reveal);
    return () => root?.removeEventListener('ogu-quiz-reveal', reveal);
  }, [scene.id, blocked, still, enabled]);

  // Read after the campus layout effect has painted the current counters.
  useEffect(() => {
    const last = previous.current;
    const frame = { ...scene, ...readFrame?.() };
    previous.current = frame;
    if (!enabled || blocked || document.hidden) return;
    audio.current?.frame(frame, ended || still);
    if (still || ended) return;
    const pulse = motion(last, frame);
    if (pulse) audio.current?.play(pulse);
  });

  return (
    <button ref={button} className="ogu-sound" type="button" aria-label="Звук"
      title={enabled ? 'Выключить звук' : 'Включить звук'} aria-pressed={enabled} onClick={toggle}>
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 9h4l5-4v14l-5-4H3z" />
        {enabled ? <path d="M16 8q4 4 0 8M19 5q7 7 0 14" /> : <path d="M16 9l6 6m0-6-6 6" />}
      </svg>
    </button>
  );
}
