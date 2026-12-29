import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { localExport, telegramExport, withTimeout } from "./localExport.js";
import winter from "./winter.webp";
import "./shareCard.css";

async function renderCard(year, { value, label, detail }) {
  const campus = new Image();
  campus.src = winter;
  await campus.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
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
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG")), "image/png");
  });
}

export function ShareCard({ year, id, fact, close, options = [], render = renderCard }) {
  const [selected, setSelected] = useState([]);
  const dialog = useRef(null);
  const active = useRef(null);
  const [readFact] = useState(() => fact);
  const [image, setImage] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const name = "ogu-" + year + "-" + id + ".png";

  function cancel() {
    active.current?.abort();
    active.current = null;
  }
  useLayoutEffect(() => {
    setBusy(false);
    setImage(null);
    return cancel;
  }, [name, selected, render, attempt]);

  useEffect(() => {
    const box = dialog.current;
    box.showModal();
    return () => box.close();
  }, []);

  useEffect(() => {
    let disposed = false, url;
    function cleanup() {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
      url = null;
    }
    async function prepare() {
      const summary = readFact(selected);
      const blob = await render(year, summary);
      if (disposed) return;
      if (!blob?.size || blob.type !== "image/png") throw new Error("PNG");
      url = URL.createObjectURL(blob);
      const preview = new Image();
      await new Promise((resolve, reject) => {
        preview.onload = resolve;
        preview.onerror = reject;
        preview.src = url;
      });
      if (disposed) return;
      const alt = [summary.label, summary.value, summary.detail].filter(Boolean).join(" · ");
      setImage({ url, alt, telegram: telegramExport(blob), ...localExport(blob, name) });
    }
    const timer = setTimeout(() => {
      withTimeout(prepare(), 12000).catch(() => {
        if (disposed) return;
        cleanup();
        setError("Не удалось подготовить PNG. Попробуйте ещё раз.");
      });
    }, 100);
    return () => {
      clearTimeout(timer);
      cleanup();
    };
  }, [readFact, year, name, selected, render, attempt]);

  async function run(action, message, upload = false) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(upload ? "upload" : "local");
    setError("");
    try {
      await withTimeout(action(controller.signal), upload ? 15000 : 90000);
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

  return <dialog ref={dialog} className="ogu-share" aria-label="Поделиться историей"
    onCancel={e => { e.preventDefault(); dismiss(); }}
    onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <article className={expanded ? "ogu-share-full" : ""}>
      <button type="button" className="ogu-share-close" onClick={dismiss}>
        {expanded ? "Назад" : "Закрыть"}
      </button>
      {image ? <button className="ogu-share-preview" type="button"
        aria-label={expanded ? "Уменьшить PNG" : "Открыть PNG"} aria-expanded={expanded}
        aria-describedby="ogu-preview-image" onClick={() => setExpanded(!expanded)}>
        <img id="ogu-preview-image" src={image.url} alt={image.alt} />
      </button> : !error &&
        <span className="ogu-share-loading" role="status">Готовим PNG…</span>}
      {!expanded && <>
        {options.length > 0 && <fieldset disabled={busy === "local"}>
          <legend>Добавить в PNG</legend>
          {options.map(({ key, label }) => <label key={key}>
            <input type="checkbox" checked={selected.includes(key)}
              onChange={event => {
                cancel();
                setImage(null);
                setError("");
                setSelected(event.target.checked ? [...selected, key] : selected.filter(item => item !== key));
              }} />{label}
          </label>)}
        </fieldset>}
        {error && <span role="alert">{error}</span>}
        {!image && error && <button type="button" className="ogu-share-primary"
          onClick={() => { setError(""); setAttempt(n => n + 1); }}>Повторить</button>}
        {image && <>
          {image.telegram && <div className="ogu-share-telegram">
            <small id="ogu-share-notice" role="status">{busy === "upload"
              ? "Загружаем PNG…" : "Картинка будет доступна по ссылке 5 минут"}</small>
            {image.telegram.story && <button type="button" className="ogu-share-primary"
              aria-describedby="ogu-share-notice" disabled={!!busy}
              onClick={() => run(image.telegram.story, "Не удалось открыть редактор истории.", true)}>В историю</button>}
            {image.telegram.download && <button type="button" disabled={!!busy}
              aria-describedby="ogu-share-notice" className={image.telegram.story ? "" : "ogu-share-primary"}
              onClick={() => run(image.telegram.download, "Не удалось открыть скачивание PNG.", true)}>Скачать PNG</button>}
          </div>}
          {image.share && <button type="button" className={image.telegram ? "" : "ogu-share-primary"} disabled={!!busy}
            onClick={() => run(image.share, "Не удалось поделиться. Нажмите на картинку, чтобы открыть PNG.")}>Поделиться</button>}
          {!image.telegram?.download && image.save && <button type="button" disabled={!!busy} className={image.share || image.telegram ? "" : "ogu-share-primary"}
            onClick={() => run(image.save, "Не удалось сохранить файл. Нажмите на картинку, чтобы открыть PNG.")}>Сохранить PNG</button>}
          {!image.telegram?.download && image.download && <a className={image.share || image.telegram ? "" : "ogu-share-primary"}
            href={image.url} download={name}>Сохранить PNG</a>}
          {!image.telegram && !image.save && !image.download && !image.share &&
            <small>Нажмите на картинку, чтобы открыть PNG и сделать снимок экрана.</small>}
        </>}
      </>}
    </article>
  </dialog>;
}
