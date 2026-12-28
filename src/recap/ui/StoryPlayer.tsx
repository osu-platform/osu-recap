import React, { useEffect, useRef, useState, type ReactNode } from 'react';
import './player.css';

export interface Story {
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
  const step = (direction: number) => move(current + direction);
  const details = story.action;
  return (
    <section
      ref={reader}
      className={'ogu-reader ' + className}
      aria-label="Итоги в ОГУ"
      tabIndex={0}
      onKeyDown={(e) => {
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
        <div className="ogu-controls">
          {story.sharePanel && !story.finale && (ended || manual) && (
            <button type="button" aria-label="Поделиться историей" aria-haspopup="dialog"
              onClick={() => setSharing(true)}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 15V2m-5 5 5-5 5 5M6 10H4v11h16V10h-2" />
              </svg>
            </button>
          )}
          <button
            type="button"
            aria-label={ended ? 'Повторить историю' : manual ? 'Продолжить' : 'Пауза'}
            onClick={toggle}
          >
            <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
              {ended ? (
                <path d="M5 5V1L0 7l5 5V8a8 8 0 1 1-1 8H1A11 11 0 1 0 5 5" />
              ) : manual ? (
                <path d="M6 3L21 12L6 21Z" />
              ) : (
                <path d="M5 3h5v18H5zm9 0h5v18h-5z" />
              )}
            </svg>
          </button>
          {onClose && (
            <button type="button" aria-label="Закрыть" onClick={onClose}>
              ×
            </button>
          )}
        </div>
        <div
          className="ogu-zones"
          onPointerDown={(e) => {
            if (!e.isPrimary || e.button !== 0) return;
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
        {story.finale && (ended || reduce) && (
          <div className="year-pass-actions">
            <button type="button" aria-haspopup="dialog" onClick={() => setSharing(true)}>Поделиться итогами</button>
            <button type="button" onClick={() => move(0)}>Пересмотреть</button>
          </div>
        )}
        {ended && current < stories.length - 1 && !details && (
          <button type="button" className="ogu-next ogu-primary" onClick={() => step(1)}>
            Дальше →
          </button>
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
