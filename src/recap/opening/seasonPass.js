import { calculate, days, windowOf } from "../core/index.ts";
import { of } from "../core/snapshot.ts";
import { monthNames } from "./months.js";

const plural = new Intl.PluralRules("ru");
function count(n, one, few, many) {
  return n + " " + ({one, few, many}[plural.select(n)] ?? many);
}

function positive(metric) {
  return metric?.audience === "personal" &&
    ["partial", "complete"].includes(metric.status) &&
    Number.isFinite(metric.value) && metric.value > 0;
}

export function totals(metrics) {
  const time = metrics["campus.time"], visits = metrics["campus.days"];
  if (!positive(time) || !positive(visits)) return null;
  const minutes = Math.floor(time.value / 60);
  const h = Math.floor(minutes / 60), m = minutes % 60;
  const full = Math.floor(minutes / 1440);
  return {
    duration: [h && h + " ч", m && m + " мин"].filter(Boolean).join(" ") || "Меньше минуты",
    days: count(visits.value, "день", "дня", "дней") + " в ОГУ",
    full: !full ? "" : full === 1 ? "Это целые сутки" :
      full < 5 ? "Это " + ["", "", "двое", "трое", "четверо"][full] + " полных суток" :
      plural.select(full) === "many" ? "Это " + full + " полных суток" : "В сутках — " + full,
  };
}

export function calendar(snapshot, firstVisit) {
  const { facts, scope, period } = snapshot;
  const selected = (f) => !scope.program || f.program === scope.program;
  const history = of(facts, "membership").filter(selected);
  // The seasons follow the reporting period even if enrollment records are missing.
  // Only shorten it when there is evidence of a later start and no earlier visit.
  const range = windowOf(period);
  const orders = of(facts, "order").filter(selected);
  const admission = orders.filter(o => o.action === "admit" && o.effective)
    .map(o => o.effective).sort()[0];
  const first = history.filter(m => m.active === "yes" && m.from && m.certainty === "confirmed")
    .map(m => m.from).sort()[0];
  const start = admission ?? (orders.every(o => o.action === "other") &&
    history.every(m => m.certainty === "confirmed" && m.from && m.active !== "unknown") ? first : null);
  const started = start && start > range.from && start < range.until &&
    (!firstVisit || firstVisit >= start) && (!first || first >= start);
  const dates = days(started ? { ...range, from: start } : range);
  const sequence = [...new Set(dates.map(d => Number(d.slice(5,7)) - 1))];
  return { title: started ? "С начала учёбы" : "В ОГУ за год", sequence, dates };
}

export function campusTimeline(snapshot) {
  const visits = new Map();
  const metrics = calculate(snapshot, {
    campusDay: (day, seconds) => visits.set(day, seconds),
  });
  return { metrics, visits };
}

export function seasonPass(snapshot, { metrics, visits } = campusTimeline(snapshot)) {
  const result = totals(metrics);
  if (!result) return null;
  const { title, sequence, dates } = calendar(snapshot, visits.keys().next().value);
  // One segment per displayed month. Keep empty days so holidays pause the count.
  const segments = new Map();
  let seconds = 0;
  for (const day of dates) {
    const key = day.slice(0, 7);
    if (!segments.has(key)) segments.set(key, [seconds]);
    seconds += visits.get(day) ?? 0;
    segments.get(key).push(seconds);
  }
  const travel = 11200;
  return { ...result, title, sequence, curve: [...segments.values()], travel, durationMs: travel + 3600 };
}

const smooth = value => {
  const x = Math.min(1, Math.max(0, value));
  return x*x*(3-2*x);
};

// One clock shared by the camera, labels, light and snow. Index 11 is December.
export function passFrame(pass, ms) {
  const { sequence, travel, durationMs, curve } = pass;
  const progress = Math.min(1, Math.max(0, (ms-520) / (travel || 1)));
  const cursor = progress * curve.length;
  const index = Math.min(curve.length-1, Math.floor(cursor));
  const month = sequence[index];
  const local = cursor-index;
  const values = curve[index];
  const point = local * (values.length-1);
  const day = Math.min(values.length-2, Math.floor(point));
  const elapsed = values[day] + (values[day+1]-values[day]) * (point-day);
  const reveal = smooth((ms-travel-600)/560);
  return {
    counter: progress === 1 ? pass.duration : Math.floor(elapsed / 3600) + " ч",
    pulse: Math.sin(reveal * Math.PI),
    month, previous: sequence[index-1] ?? 11,
    blend: smooth(local / .86),
    name: monthNames[month],
    monthOpacity: smooth((ms-490)/360) * (1-smooth((ms-travel-250)/340)),
    fade: smooth(ms/490),
    flight: Math.min(1, Math.max(0, ms / (travel + 1600))),
    reveal,
    extra: smooth((ms-travel-1380)/510),
    end: ms >= durationMs,
  };
}
