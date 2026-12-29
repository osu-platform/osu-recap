import winter from "./winter.webp";

const cream = "#fff6dd", gold = "#ffda85";
const ease = t => {
  const x = Math.max(0, Math.min(1, t));
  return x*x*(3-2*x);
};

export function drawFinale(ctx, width, height, summary, time, exporting = false) {
  const { label, hero, line, rows, greeting } = summary;
  const unit = Math.min(width / 390, height / 680);
  const middle = width / 2;
  const reveal = start => ease((time - start) / 760);
  const move = ease(time / 1600);
  ctx.save();
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, "#091638f5");
  sky.addColorStop(.33, "#102353e6");
  sky.addColorStop(rows.length ? .54 : .39, "#142651bb");
  sky.addColorStop(rows.length ? .65 : .56, "#10265700");
  sky.addColorStop(.74, "#09173910");
  sky.addColorStop(.86, "#071633cb");
  sky.addColorStop(1, "#071633ec");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "#091535ce";
  ctx.shadowBlur = 6 * unit;
  ctx.shadowOffsetY = 2 * unit;
  function text(value, y, size, alpha, color = cream, serif = false, x = middle, max = width*.94) {
    if (!value || !alpha) return;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.font = (serif ? "italic bold " : "600 ") + size*unit + "px " +
      (serif ? "Georgia, serif" : "system-ui, sans-serif");
    ctx.fillText(value, x, height*y, max);
  }
  text(label, .124, 29, reveal(520), cream, true);
  text(hero[0], .213, 59, reveal(840), gold, true);
  text(hero[1], .273, 20, reveal(840));
  text(line, .333, 19, reveal(1340));
  rows.forEach(({ key, value, caption, detail }, index) => {
    const grades = key === "grades";
    const y = (hero.length ? (line ? .408 : .36) : .237) + index*.102;
    const alpha = reveal(grades ? 2160 : 1770);
    if (value) {
      const t = grades ? move : 1;
      const x = middle - 76*unit*t;
      text(value, .226 + (y-.226)*t, 85-51*t, grades ? 1 : alpha,
        grades && t < 1 ? gold : cream, true, x, (240-150*t)*unit);
      text(caption, y, 20, alpha, cream, false, middle+49*unit);
    } else text(caption, y, 20, alpha);
    text(detail, y+.038, 17, alpha, "#e0edff");
  });
  const holiday = reveal(3040);
  const baseline = exporting ? .877 : .824;
  text(greeting, baseline + .016*(1-holiday), 39, holiday, cream, true);
  for (const sign of [-1, 1]) {
    text("✦", baseline-.014, 19, holiday, gold, false, middle+sign*166*unit);
    text("✦", baseline+.012, 10, holiday, gold, false, middle+sign*156*unit);
  }
  ctx.restore();
}

// Only the public background is shared across panels. No user pixels here.
let background;
export function winterBackground() {
  if (!background) {
    const campus = new Image();
    campus.src = winter;
    background = campus.decode().then(() => campus).catch(error => {
      background = undefined;
      throw error;
    });
  }
  return background;
}

export function renderFinale(ctx, campus, _year, summary) {
  const scale = Math.max(1080/campus.width, 1920/campus.height);
  const w = campus.width*scale, h = campus.height*scale;
  ctx.drawImage(campus, (1080-w)/2, (1920-h)/2, w, h);
  drawFinale(ctx, 1080, 1920, summary, 4500, true);
}
