import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import './player.css';
import { StorySound } from './StorySound';

export interface Story {
  soundFrame?: () => import('./sound.ts').SceneData;
  id: string;
  title: string;
  durationMs: number;
  scene: (elapsedMs: number) => ReactNode;
  /** Expose scene controls to assistive technology and remount on replay. */
  interactive?: boolean;
  sharePanel?: (close: () => void) => ReactNode;
  finale?: boolean;
  /** Optional motion on the last frame. Return a cleanup that freezes it. */
  startAmbient?: () => (() => void) | undefined;
  action?: { primary?: boolean; label: string; title: string; content: ReactNode };
}
export interface StoryPlayerProps {
  stories: readonly Story[];
  onFinish?: () => void;
  onClose?: () => void;
  empty?: ReactNode;
  paused?: boolean;
  className?: string;
}

function useReducedMotion() {
  const [reduce, set] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => set(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduce;
}

export function StoryPlayer({
  stories,
  onFinish,
  onClose,
  empty,
  paused = false,
  className = '',
}: StoryPlayerProps) {
  const [index, setIndex] = useState(0);
  const [replay, setReplay] = useState(0);
  const current = Math.min(index, stories.length - 1);
  const story = stories[current];
  const [manual, setManual] = useState(false);
  const [panel, setPanel] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [held, setHeld] = useState(false);
  const [tabbing, setTabbing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [ended, setEnded] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const time = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const reader = useRef<HTMLElement>(null);
  const press = useRef<{ id: number; start: number; x: number; y: number } | undefined>(undefined);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (document.activeElement === document.body) reader.current?.focus({ preventScroll: true });
  }, [Boolean(story)]);
  const suspended = paused || manual || panel || sharing || held || hidden;
  const stopped = suspended || ended;
  const startAmbient = story?.startAmbient;
  useEffect(() => {
    if (!ended || suspended || reduce || document.hidden) return;
    return startAmbient?.();
  }, [story?.id, startAmbient, ended, suspended, reduce]);
  const duration =
    story && Number.isFinite(story.durationMs) && story.durationMs > 0 ? story.durationMs : 8000;
  const finish = () => {
    if (ended) return;
    setEnded(true);
    time.current = duration;
    setElapsed(duration);
    if (current === stories.length - 1) onFinish?.();
  };
  const move = (target: number) => {
    setTabbing(false);
    if (target >= stories.length) return finish();
    if (story?.interactive && Math.max(0, target) === current) setReplay((n) => n + 1);
    setManual(false);
    setEnded(false);
    setPanel(false);
    setHeld(false);
    time.current = 0;
    setElapsed(0);
    setIndex(Math.max(0, target));
  };
  const complete = useRef(() => {});
  useEffect(() => {
    complete.current = finish;
  });
  useEffect(() => {
    const visibility = () => {
      setHidden(document.hidden);
      press.current = undefined;
      setHeld(false);
    };
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  useEffect(() => {
    time.current = 0;
    setElapsed(0);
    setPanel(false);
    setSharing(false);
    setEnded(false);
  }, [story?.id, duration]);
  useEffect(() => {
    if (!story || stopped) return;
    let frame = 0,
      previous = performance.now();
    const tick = (now: number) => {
      time.current = Math.min(duration, time.current + Math.max(0, now - previous));
      previous = now;
      setElapsed(time.current);
      if (time.current >= duration) complete.current();
      else frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [story?.id, duration, stopped, current]);
  useEffect(() => {
    const box = dialog.current;
    if (!panel || !box) return;
    box.showModal();
    return () => box.close();
  }, [panel]);
  if (!story) return <div className="ogu-empty">{empty ?? 'Пока нет доступных историй'}</div>;
  const toggle = () => (ended ? move(current) : setManual((p) => !p));
  const step = (direction: number) => {
    if (direction < 0 && current === 0 && onClose) return onClose();
    move(current + direction);
  };
  const details = story.action;
  return (
    <section
      ref={reader}
      className={'ogu-reader ' + className}
      aria-label="Итоги в ОГУ"
      tabIndex={-1}
      data-tabbing={tabbing || undefined}
      onPointerDownCapture={() => setTabbing(false)}
      onKeyDown={(e) => {
        setTabbing(e.key === 'Tab');
        if (sharing || panel || e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowUp' && details) setPanel(true);
        else if (e.key === ' ' && e.target === e.currentTarget) toggle();
        else if (e.key === 'Escape') onClose?.();
        else return;
        e.preventDefault();
      }}
    >
      <div className="ogu-page" onContextMenu={(e) => e.preventDefault()}>
        <StorySound id={story.id} elapsed={elapsed} duration={duration}
          blocked={suspended} still={reduce} ended={ended} readFrame={story.soundFrame}
          hasGate={stories.some((item) => item.id === 'familiar-gate')}
          hasLongest={stories.some((item) => item.id === 'longest-day')} />
        <div
          className="ogu-art"
          data-suspended={suspended || reduce || undefined}
          aria-hidden={story.interactive ? undefined : true}
          key={story.interactive ? story.id + ':' + replay : story.id}
        >
          {story.scene(reduce ? duration : elapsed)}
        </div>
        <div className="ogu-bars" aria-hidden="true">
          {stories.map((s, i) => (
            <span key={s.id}>
              <i
                style={{
                  transform:
                    'scaleX(' + (i < current ? 1 : i === current ? elapsed / duration : 0) + ')',
                }}
              />
            </span>
          ))}
        </div>
        <span className="ogu-announcement" aria-live="polite">
          {current + 1} из {stories.length}. {story.title}
        </span>
        <div
          className="ogu-zones"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
            e.preventDefault();
            reader.current?.focus({ preventScroll: true });
            press.current = {
              id: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              start: performance.now(),
            };
            e.currentTarget.setPointerCapture(e.pointerId);
            setHeld(true);
          }}
          onLostPointerCapture={(e) => {
            if (press.current?.id !== e.pointerId) return;
            press.current = undefined;
            setHeld(false);
          }}
          onPointerUp={(e) => {
            const p = press.current;
            if (!p || p.id !== e.pointerId) return;
            setHeld(false);
            press.current = undefined;
            const dx = e.clientX - p.x,
              dy = e.clientY - p.y;
            if (dy > 64 && dy > Math.abs(dx) && onClose) {
              onClose();
              return;
            }
            if (dy < -40 && Math.abs(dy) > Math.abs(dx) && details) {
              setPanel(true);
              return;
            }
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
              step(dx < 0 ? 1 : -1);
              return;
            }
            if (performance.now() - p.start > 300 || Math.abs(dy) > 20) return;
            const bounds = e.currentTarget.getBoundingClientRect();
            step(p.x - bounds.left < bounds.width * 0.35 ? -1 : 1);
          }}
        >
          {[-1, 1].map((delta) => (
            <button
              type="button"
              key={delta}
              aria-label={delta < 0 ? 'Назад' : 'Дальше'}
              onClick={(e) => {
                if (e.detail === 0) step(delta);
              }}
            />
          ))}
        </div>
        {(ended || manual || reduce) && (
          <div className="ogu-controls">
            {story.sharePanel && (
              <button type="button" aria-haspopup="dialog" onClick={() => setSharing(true)}>
                {!story.finale && (
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 3 3 10l7 3 3 8 8-18ZM10 13 21 3" />
                  </svg>
                )}
                {story.finale ? 'Поделиться итогами' : 'Поделиться'}
              </button>
            )}
            {story.finale ? (
              <button type="button" onClick={() => move(0)}>Пересмотреть</button>
            ) : current < stories.length - 1 && (
              <button type="button" onClick={() => step(1)}>Дальше →</button>
            )}
          </div>
        )}
        {details && (
          <button
            type="button"
            className={'ogu-action' + (details.primary ? ' ogu-primary' : '')}
            onClick={() => setPanel(true)}
          >
            {details.label}
          </button>
        )}
      </div>
      {sharing && story.sharePanel?.(() => {
        setSharing(false);
        requestAnimationFrame(() => reader.current?.focus({ preventScroll: true }));
      })}
      {panel && details && (
        <dialog
          ref={dialog}
          className="ogu-dialog"
          aria-label={details.title}
          onCancel={() => setPanel(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPanel(false);
          }}
        >
          <article>
            <h2>{details.title}</h2>
            {details.content}
            <button type="button" onClick={() => setPanel(false)}>
              Вернуться к истории
            </button>
          </article>
        </dialog>
      )}
    </section>
  );
}
