import React, { useEffect, useRef, useState } from "react";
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

function supportedFile(blob, name) {
  try {
    if (navigator.share && navigator.canShare) {
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare({ files: [file] })) return file;
    }
  } catch {
    // Saving remains available in restricted webviews.
  }
}

export function ShareCard({ year, id, fact, close, options = [], render = renderCard }) {
  const [selected, setSelected] = useState([]);
  const dialog = useRef(null);
  const [readFact] = useState(() => fact);
  const [image, setImage] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = "ogu-" + year + "-" + id + ".png";
  useEffect(() => {
    const box = dialog.current;
    box.showModal();
    return () => box.close();
  }, []);
  useEffect(() => {
    let disposed = false, url;
    async function prepare() {
      const summary = readFact(selected);
      const blob = await render(year, summary);
      if (disposed) return;
      url = URL.createObjectURL(blob);
      setImage({ url, file: supportedFile(blob, name),
        alt: [summary.label, summary.value, summary.detail].filter(Boolean).join(" · ") });
    }
    prepare().catch(() => {
      if (!disposed) setError("Не удалось создать PNG. Закройте окно и попробуйте ещё раз.");
    });
    return () => {
      disposed = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [readFact, year, name, selected, render]);

  async function share() {
    setBusy(true);
    setError("");
    try {
      await navigator.share({ files: [image.file] });
    } catch (e) {
      if (e.name !== "AbortError") setError("Не удалось поделиться. Сохраните PNG.");
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="ogu-share" aria-label="Поделиться историей"
    onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <article>
      <button type="button" onClick={close}>Закрыть</button>
      {image ? <img src={image.url} alt={image.alt} /> : !error && <span>Готовим PNG…</span>}
      {options.map(({ key, label }) => <label key={key}>
        <input type="checkbox" disabled={busy} checked={selected.includes(key)}
          onChange={event => {
            setImage(null);
            setError("");
            setSelected(event.target.checked ? [...selected, key] : selected.filter(item => item !== key));
          }} /> Добавить {label.toLowerCase()}
      </label>)}
      {error && <span role="alert">{error}</span>}
      {image?.file && <button type="button" disabled={busy} onClick={share}>Поделиться</button>}
      {image && <a href={image.url} download={name}>Сохранить PNG</a>}
    </article>
  </dialog>;
}
