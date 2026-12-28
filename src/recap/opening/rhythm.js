import { calculate } from "../core/metrics.ts";
import { of, enrolled } from "../core/snapshot.ts";
import { DAY, stamp, contains, windowOf } from "../core/time.ts";

function series(map, metric, arrival) {
  if (map.size < 5 || metric?.audience !== "personal" ||
      !Number.isFinite(metric.value) || metric.base !== map.size) return null;
  const times = [...map.values()];
  const mid = metric.value;
  const minutes = Math.round(mid / 60) % 1440;
  const pad = n => String(n).padStart(2, "0");
  // For a split sample the two central observations bracket an empty hour.
  const gap = times.every(t => Math.abs(t - mid) >= 1800);
  const label = arrival ? (gap ? "Медиана входа" : "Обычно приходишь")
    : (gap ? "Медиана выхода" : "Обычно уходишь");
  const count = times.filter(t => arrival ? t < 32400 : t >= 64800).length;
  return { times, mid, label, clock:pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60),
    count, share:count / times.length, arrival };
}

export function rhythmData(s, metrics = calculate(s)) {
  const range = windowOf(s.period);
  const hi = Math.min(stamp(s.period.cutoff), stamp(range.until));
  const full = new Set(of(s.facts, "day").filter(d => d.closed && d.scale === "usable" &&
    contains(range, d.day) && enrolled(s.facts, d.day)).map(d => d.day));
  const first = new Map(), last = new Map();
  for (const e of of(s.facts, "edge")) {
    const day = e.time.at.slice(0, 10), t = stamp(e.time.at);
    if (!full.has(day) || t >= hi) continue;
    if (e.direction === "in") first.set(day, Math.min(first.get(day) ?? DAY, t % DAY));
    if (e.direction === "out") last.set(day, Math.max(last.get(day) ?? 0, t % DAY));
  }
  const rings = [series(first, metrics["rhythm.arrival"], true),
    series(last, metrics["rhythm.departure"], false)].filter(Boolean);
  if (!rings.length) return null;
  const best = rings.filter(r => r.count >= 3).sort((a,b) => b.share - a.share)[0];
  const plural = best && new Intl.PluralRules("ru").select(best.count);
  const days = {one:"день",few:"дня"}[plural] ?? "дней";
  const fact = best ? {
    label:best.arrival ? "Первый вход до 09:00" : "Последний выход с 18:00",
    amount:best.count + " " + days + " из " + best.times.length,
    arrival:best.arrival,
  } : null;
  return { rings, fact };
}
