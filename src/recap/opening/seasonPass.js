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

export function calendar(snapshot) {
  const { facts, scope, period } = snapshot;
  const selected = (f) => !scope.program || f.program === scope.program;
  const history = of(facts, "membership").filter(selected);
  const neutral = { title: "В ОГУ за год", sequence: [] };
  if (!history.length || history.some(m => m.certainty !== "confirmed" || !m.from || m.active === "unknown")) return neutral;
  const active = history.filter(m => m.active === "yes").sort((a,b) => a.from.localeCompare(b.from));
  const first = active[0]?.from;
  if (!first) return neutral;
  const orders = of(facts, "order").filter(selected);
  const admission = orders.some(o => o.action === "admit" && o.effective === first);
  const started = first > period.bounds.from;
  // A transfer alone cannot establish the date of entry into the university.
  if (started && !admission && orders.some(o => o.action !== "other")) return neutral;
  const dates = days(windowOf(period)).filter(day => active.some(m =>
    day >= m.from && (!m.until || day < m.until)));
  const sequence = [...new Set(dates.map(d => d.slice(0,7)))].map(d => Number(d.slice(5))-1);
  return { title: started && sequence.length ? "С начала учёбы" : neutral.title, sequence };
}

export function seasonPass(snapshot) {
  const visits = new Map();
  const result = totals(calculate(snapshot, {
    campusDay: (day, seconds) => visits.set(day, seconds),
  }));
  if (!result) return null;
  let { title, sequence } = calendar(snapshot);
  const dates = days(windowOf(snapshot.period));
  // Enrollment records may start after the first actual visit (e.g. a transfer).
  // Keep the entire observed interval rather than jumping to a larger total at the end.
  const monthOf = day => Number(day.slice(5, 7)) - 1;
  const firstVisit = visits.keys().next().value;
  if (sequence.length && firstVisit && !sequence.includes(monthOf(firstVisit))) {
    title = "В ОГУ за год";
    sequence = [...new Set(dates.filter(day => day >= firstVisit || sequence.includes(monthOf(day))).map(monthOf))];
  }
  // One segment per displayed month. Keep empty days so holidays pause the count.
  const segments = new Map();
  let seconds = 0;
  for (const day of dates) {
    const month = monthOf(day);
    if (sequence.length && !sequence.includes(month)) continue;
    const key = sequence.length ? day.slice(0, 7) : "";
    if (!segments.has(key)) segments.set(key, [seconds]);
    seconds += visits.get(day) ?? 0;
    segments.get(key).push(seconds);
  }
  const travel = sequence.length ? 8800 : 3400;
  return { ...result, title, sequence, curve: [...segments.values()], travel, durationMs: travel + 4100 };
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
  const month = sequence[index] ?? 11;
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
    monthOpacity: sequence.length ? smooth((ms-490)/360) * (1-smooth((ms-travel-250)/340)) : 0,
    fade: smooth(ms/490),
    pull: smooth(ms/(travel ? 3250 : 960)),
    reveal,
    extra: smooth((ms-travel-1380)/510),
    end: ms >= durationMs,
  };
}
