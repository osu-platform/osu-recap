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
    days: count(visits.value, "день", "дня", "дней") + " с визитами",
    full: full ? "Полных суток — " + full : "",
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
  const result = totals(calculate(snapshot));
  if (!result) return null;
  const { title, sequence } = calendar(snapshot);
  const travel = sequence.length ? 8800 : 0;
  return { ...result, title, sequence, travel, durationMs: travel + 4100 };
}

const smooth = value => {
  const x = Math.min(1, Math.max(0, value));
  return x*x*(3-2*x);
};

// One clock shared by the camera, labels, light and snow. Index 11 is December.
export function passFrame(pass, ms) {
  const { sequence, travel, durationMs } = pass;
  const progress = Math.min(1, Math.max(0, (ms-520) / (travel || 1)));
  const cursor = progress * sequence.length;
  const index = Math.min(sequence.length-1, Math.floor(cursor));
  const month = sequence[index] ?? 11;
  const local = cursor-index;
  const reveal = smooth((ms-travel-600)/560);
  return {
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
