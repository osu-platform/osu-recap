import React, { useEffect, useRef } from 'react';

// The same camera path as the opening. The welcome lights are decorative,
// never a claim about a particular student's visits.
export function CampusBackdrop({ loading, ready, paused }) {
  const view = useRef(null);
  const update = useRef(null);
  useEffect(() => {
    const root = view.current;
    const canvas = root.querySelector('canvas');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let scene, frame, disposed = false;
    let time = 1790, target = time, last, frozen = false;
    function stop() {
      cancelAnimationFrame(frame);
      last = undefined;
    }
    function tick(now) {
      if (last == null) last = now - 50;
      const step = now - last;
      if (step >= 48) {
        last = now;
        const distance = target - time;
        const speed = target === 3480 ? 0.38 : 2;
        time += Math.sign(distance) * Math.min(Math.abs(distance), speed * Math.min(step, 100));
        scene.render(time);
      }
      if (time !== target) frame = requestAnimationFrame(tick);
    }
    function sync() {
      stop();
      if (!scene || frozen || document.hidden) return;
      if (motion.matches) scene.render(time = target);
      else if (time !== target) frame = requestAnimationFrame(tick);
    }
    update.current = (busy, done, paused) => {
      target = busy ? 3480 : done ? 3900 : 1790;
      frozen = paused;
      sync();
    };
    function fallback() {
      stop();
      delete root.dataset.live;
      scene?.dispose();
      scene = null;
    }
    canvas.addEventListener('webglcontextlost', fallback);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener?.('change', sync);
    import('../opening/scene').then(({ mountScene }) => {
      if (disposed) return;
      scene = mountScene(root, { visited: [17, 1, 2, 3, 4, 6, 20] });
      if (!scene) return;
      scene.render(time);
      root.dataset.live = 'true';
      sync();
    }).catch(fallback);
    return () => {
      disposed = true;
      update.current = null;
      canvas.removeEventListener('webglcontextlost', fallback);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener?.('change', sync);
      fallback();
    };
  }, []);
  useEffect(() => update.current?.(loading, ready, paused), [loading, ready, paused]);
  // Warm the player while the user is still on the campus. OpeningView
  // provides the retry screen if a fresh import fails after a lost connection.
  useEffect(() => {
    if (loading || ready) void import('../opening/Opening.jsx').catch(() => {});
  }, [loading, ready]);
  return (
    <div className="campus-window" aria-hidden="true">
      <div className="campus-view" ref={view}>
        <canvas />
        {/* The shared camera also controls the story title and mascot. */}
        <h1 hidden />
        <svg><path stroke="#ed4938" /></svg>
      </div>
      <div className="campus-snow" />
    </div>
  );
}
