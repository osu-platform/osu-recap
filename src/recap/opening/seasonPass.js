import { calculate, days, windowOf } from "../core/index.ts";
import { of } from "../core/snapshot.ts";
import { contains } from "../core/time.ts";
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
  return { title: started ? "С начала учёбы" : "В ОГУ за год", sequence, dates, started };
}

export function campusTimeline(snapshot) {
  const visits = new Map();
  const metrics = calculate(snapshot, {
    campusDay: (day, seconds) => visits.set(day, seconds),
  });
  return { metrics, visits };
}

function clock(seconds) {
  const minutes = Math.floor(seconds / 60);
  return Math.floor(minutes / 60) + " ч " + String(minutes % 60).padStart(2, "0") + " мин";
}

function autumnShare({ period, scope, facts }, visits) {
  if (period.mode === "term" || period.terms.length === 1) return "";
  const year = period.bounds.from.slice(0, 4);
  const terms = of(facts, "term").filter(t => t.evidence === "official" &&
    t.days?.from?.startsWith(year + "-") && t.days.until > t.days.from &&
    (!scope.program || t.program === scope.program));
  // Classify recorded terms by their start, never manufacture a semester boundary.
  const spring = terms.filter(t => Number(t.days.from.slice(5, 7)) <= 6);
  const autumn = terms.filter(t => Number(t.days.from.slice(5, 7)) >= 8);
  const official = spring.length === 1 && autumn.length === 1 &&
    spring[0].program === autumn[0].program && spring[0].days.until <= autumn[0].days.from;
  if (!official && (terms.length || period.mode !== "calendar")) return "";
  let before = 0, after = 0;
  for (const [day, duration] of visits) {
    if (official) {
      if (contains(spring[0].days, day)) before += duration;
      if (contains(autumn[0].days, day)) after += duration;
    } else if (day.startsWith(year + "-")) {
      const month = Number(day.slice(5, 7));
      if (month >= 2 && month <= 6) before += duration;
      if (month >= 9) after += duration;
    }
  }
  if (before < 60 || after < 60) return "";
  return (official ? "Осенний семестр — " : "С сентября — ") + clock(after);
}

export function seasonPass(snapshot, { metrics, visits } = campusTimeline(snapshot)) {
  const result = totals(metrics);
  if (!result) return null;
  const { title, sequence, dates, started } = calendar(snapshot, visits.keys().next().value);
  // Invert the cumulative visit time. Each day occupies its actual share
  // of the flight. Empty dates have no label but still change the scenery.
  const travel = 11200;
  const total = metrics["campus.time"].value;
  const months = sequence.map(month => ({ month, days: 0, start: Infinity, end: 0 }));
  const curve = [];
  let seconds = 0;
  for (const day of dates) {
    const month = months[sequence.indexOf(Number(day.slice(5, 7)) - 1)];
    month.days++;
    const start = travel * seconds / total;
    seconds += visits.get(day) ?? 0;
    const end = travel * seconds / total;
    month.start = Math.min(month.start, start);
    month.end = end;
    // Broaden short and zero-length steps only for palette interpolation.
    const width = Math.max(1400, end - start);
    curve.push({ month, from: Math.max(0, (start + end - width) / 2), until: (start + end + width) / 2 });
  }
  return { ...result, title, sequence, curve, total, travel, durationMs: travel + 3600,
    labels: months.filter(m => m.end > m.start),
    autumn: started && sequence[0] >= 7 ? "" : autumnShare(snapshot, visits) };
}

const smooth = value => {
  const x = Math.min(1, Math.max(0, value));
  return x*x*(3-2*x);
};

// The camera follows wall time, so even a long gap cannot accelerate it.
export function passFrame(pass, ms) {
  const { sequence, travel, durationMs, curve, labels } = pass;
  const progress = Math.min(1, Math.max(0, ms / travel));
  const label = labels.find(m => ms < m.end) ?? labels.at(-1);
  let cursor = 0;
  for (const { from, until, month } of curve) {
    cursor += smooth((ms - from) / (until - from)) / month.days;
  }
  const index = Math.min(sequence.length-1, Math.floor(cursor));
  const month = sequence[index];
  const reveal = smooth((ms-travel-600)/560);
  return {
    counter: progress === 1 ? pass.duration : clock(progress * pass.total),
    pulse: Math.sin(reveal * Math.PI),
    month, previous: sequence[index-1] ?? 11,
    blend: smooth((cursor-index) / .86),
    name: monthNames[label.month],
    monthOpacity: smooth((ms-label.start)/150) * smooth((label.end-ms)/150),
    fade: smooth(ms/490),
    flight: Math.min(1, Math.max(0, ms / (travel + 1600))),
    reveal,
    extra: smooth((ms-travel-1380)/510),
    end: ms >= durationMs,
  };
}
