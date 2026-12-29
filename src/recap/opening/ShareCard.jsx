import React, { useLayoutEffect, useRef, useState } from "react";
import { localExport, telegramExport, withTimeout } from "./localExport.js";
import { winterBackground } from "./passArt.js";
import { encodeCard } from "./cardPng.js";
import "./shareCard.css";

function renderCard(ctx, campus, year, { value, label, detail }) {
  ctx.drawImage(campus, 0, 0, 1080, 1920);
  const sky = ctx.createLinearGradient(0, 0, 0, 1000);
  sky.addColorStop(0, "#081839");
  sky.addColorStop(.28, "#102957de");
  sky.addColorStop(1, "#10295700");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1080, 1000);
  for (let i = 1; i < 105; i++) {
    ctx.fillStyle = i % 4 ? "#bddfff55" : "#fff7da99";
    ctx.beginPath();
    ctx.arc((i * 389) % 1080, (i * i * 19) % 900, 1 + i % 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  function line(text, y, size, weight, color) {
    ctx.font = weight + " " + size + "px system-ui, sans-serif";
    const scale = Math.min(1, 960 / ctx.measureText(text).width);
    ctx.font = weight + " " + Math.floor(size * scale) + "px system-ui, sans-serif";
    ctx.fillStyle = color;
    ctx.fillText(text, 540, y);
  }
  line(value === String(year) && label === "Мой год в ОГУ" ? "ОГУ" : "ОГУ  ·  " + year,
    86, 46, 750, "#b8dcff");
  line(label, 211, 70, 650, "#fff6dd");
  line(value, 374, 210, 850, "#ffcf63");
  if (detail) line(detail, 535, 53, 550, "#fff6dd");
}

export function ShareCard(props) {
  const identity = JSON.stringify([props.id, props.year, props.fact([]), props.options]);
  return <Panel key={identity} {...props} />;
}

function Panel({ year, id, fact, close, options = [], render = renderCard }) {
  const [selected, setSelected] = useState([]);
  const dialog = useRef(null);
  const canvas = useRef(null);
  const active = useRef(null);
  const pending = useRef(null);
  const cache = useRef(new Map());
  const encoding = useRef(Promise.resolve());
  const [image, setImage] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const name = "ogu-" + year + "-" + id + ".png";
  const [controls] = useState(() => {
    const probe = new Blob(["x"], { type: "image/png" });
    return { ...localExport(probe, name), telegram: telegramExport(probe) };
  });
  const summary = fact(selected);
  const key = JSON.stringify([selected, summary]);
  const alt = [summary.label, summary.value, summary.detail].filter(Boolean).join(" · ");

  function cancel() {
    active.current?.abort();
    active.current = null;
  }

  useLayoutEffect(() => {
    const box = dialog.current;
    box.showModal();
    return () => box.close();
  }, []);

  useLayoutEffect(() => {
    const node = canvas.current;
    let disposed = false, url;
    setBusy(false);
    setImage(null);
    setError("");
    node.dataset.ready = "false";
    const ctx = node.getContext("2d", { alpha: false, willReadFrequently: !!controls.telegram });
    async function prepare() {
      const campus = await winterBackground();
      if (disposed) return;
      ctx.save();
      try {
        render(ctx, campus, year, summary);
      } finally {
        ctx.restore();
      }
      node.dataset.ready = "true";
      let entry = cache.current.get(key);
      if (!entry) {
        // At most one pixel buffer is being encoded, even with rapid toggles.
        const task = encoding.current.then(() => disposed ? null : encodeCard(node, !!controls.telegram));
        encoding.current = task.then(() => {}, () => {});
        const blob = await task;
        if (disposed) return;
        if (!blob?.size || blob.type !== "image/png") throw new Error("PNG");
        entry = { blob, ...localExport(blob, name), telegram: telegramExport(blob) };
        if (blob.size <= 3 * 1024 * 1024) {
          if (cache.current.size >= 2) cache.current.delete(cache.current.keys().next().value);
          cache.current.set(key, entry);
        }
      }
      if (entry.download && !entry.telegram?.download) url = URL.createObjectURL(entry.blob);
      setImage({ ...entry, url });
      return entry;
    }
    pending.current = withTimeout(prepare(), 12000).catch(() => {
      if (disposed) return;
      disposed = true;
      setError("Не удалось подготовить PNG. Попробуйте ещё раз.");
    });
    return () => {
      disposed = true;
      pending.current = null;
      cancel();
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, year, name, render, attempt, controls]);

  function telegramAction(method, message) {
    run(async signal => {
      const entry = image ?? await pending.current;
      if (!entry || signal.aborted) return;
      await entry.telegram[method](signal);
    }, message, true);
  }

  async function run(action, message, upload = false) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(upload ? "upload" : "local");
    setError("");
    try {
      await withTimeout(action(controller.signal), upload ? 45000 : 90000);
    } catch (e) {
      if (!controller.signal.aborted && e?.name !== "AbortError") setError(message);
    } finally {
      if (controller === active.current) {
        cancel();
        setBusy(false);
      }
    }
  }

  function dismiss() {
    if (expanded) setExpanded(false);
    else {
      cancel();
      close();
    }
  }

  const available = image ?? controls;
  const telegramDisabled = !!busy || (!image && !!error);
  const disabled = !image || !!busy;

  const systemShare = available.share && (
    <button type="button" className={available.telegram ? "ogu-share-secondary" : "ogu-share-primary"}
      disabled={disabled}
      onClick={() => run(available.share, "Не удалось поделиться. Нажмите на картинку, чтобы открыть PNG.")}>
      Поделиться
    </button>
  );

  return <dialog ref={dialog} className="ogu-share" aria-label="Поделиться историей"
    onCancel={e => { e.preventDefault(); dismiss(); }}
    onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <article className={expanded ? "ogu-share-full" : ""}>
      <button type="button" className="ogu-share-close" onClick={dismiss}>
        {expanded ? "Назад" : "Закрыть"}
      </button>
      <button className="ogu-share-preview" type="button"
        aria-label={expanded ? "Уменьшить PNG" : "Открыть PNG"} aria-expanded={expanded}
        aria-describedby="ogu-preview-image" onClick={() => setExpanded(!expanded)}>
        <canvas id="ogu-preview-image" ref={canvas} width="1080" height="1920" role="img" aria-label={alt} />
      </button>
      {!expanded && <>
        {options.length > 0 && <fieldset disabled={busy === "local"}>
          <legend>Добавить в PNG</legend>
          {options.map(({ key, label }) => <label key={key}>
            <input type="checkbox" checked={selected.includes(key)}
              onChange={event => {
                cancel();
                setSelected(event.target.checked ? [...selected, key] : selected.filter(item => item !== key));
              }} />{label}
          </label>)}
        </fieldset>}
        {error && <span role="alert">{error}</span>}
        {!image && error && <button type="button" className="ogu-share-primary"
          onClick={() => { setError(""); setAttempt(n => n + 1); }}>Повторить</button>}
        {available.telegram && <small className="ogu-share-status" id="ogu-share-notice" role="status">{busy === "upload"
              ? image ? "Загружаем PNG…" : "Готовим PNG…" : "Картинка будет доступна по ссылке 5 минут"}</small>}
        <div className="ogu-share-actions">
          {!available.telegram && systemShare}
            {available.telegram?.story && <button type="button" className="ogu-share-primary"
              aria-describedby="ogu-share-notice" disabled={telegramDisabled}
              onClick={() => telegramAction("story", "Не удалось открыть редактор истории.")}>В историю</button>}
            {available.telegram?.download && <button type="button" disabled={telegramDisabled} data-download
              aria-describedby="ogu-share-notice" className={available.telegram.story ? "" : "ogu-share-primary"}
              onClick={() => telegramAction("download", "Не удалось открыть скачивание PNG.")}>Скачать PNG</button>}

          {!available.telegram?.download && available.save && <button data-download type="button" disabled={disabled} className={available.share || available.telegram ? "" : "ogu-share-primary"}
            onClick={() => run(available.save, "Не удалось сохранить файл. Нажмите на картинку, чтобы открыть PNG.")}>Сохранить PNG</button>}
          {!available.telegram?.download && available.download && <a data-download className={available.share || available.telegram ? "" : "ogu-share-primary"}
            href={disabled ? undefined : available.url} aria-disabled={disabled} download={name}>Сохранить PNG</a>}
        </div>
        {available.telegram && systemShare}
        {!available.telegram && !available.save && !available.download && !available.share &&
            <small>Нажмите на картинку, чтобы открыть PNG и сделать снимок экрана.</small>}
      </>}
    </article>
  </dialog>;
}
