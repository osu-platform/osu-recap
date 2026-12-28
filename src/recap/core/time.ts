import type { Days, Period, Clock, Day, Length } from './types.ts';

// Integer seconds on a local calendar axis. No host timezone conversions.
export const DAY = 86400;
export const stamp = (at: string) =>
  Date.parse(at + (at.length === 10 ? 'T00:00:00' : '') + 'Z') / 1000;
export const iso = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 19);
export const dateOf = (sec: number) => iso(sec).slice(0, 10);
export const next = (d: Day) => dateOf(stamp(d) + DAY);
export function date(text: string) {
  const m = text.match(/\b(\d{2})\.(\d{2})\.(\d{4})\b/);
  if (!m) return null;
  const d = m[3] + '-' + m[2] + '-' + m[1];
  return Number.isFinite(stamp(d)) && dateOf(stamp(d)) === d ? d : null;
}
export function length(text: string): Length | null {
  const m = /^(\d{1,4}):([0-5]\d)(?::([0-5]\d))?$/.exec(text);
  return m
    ? {
        seconds: +m[1] * 3600 + +m[2] * 60 + Number(m[3] ?? 0),
        precision: m[3] ? 'second' : 'minute',
      }
    : null;
}
export function clock(day: Day, text: string, end = false): Clock | null {
  const t = length(text);
  return t && t.seconds < (end ? DAY + 1 : DAY)
    ? { at: iso(stamp(day) + t.seconds), precision: t.precision }
    : null;
}
export function windowOf(p: Period): Days {
  const { from, until } = p.bounds;
  if (
    p.zone !== 'Asia/Yekaterinburg' ||
    from >= until ||
    ![from, until].every((d) => Number.isFinite(stamp(d)) && dateOf(stamp(d)) === d) ||
    !Number.isFinite(stamp(p.cutoff)) ||
    iso(stamp(p.cutoff)) !== p.cutoff
  )
    throw RangeError('Invalid local period');
  const end = dateOf(stamp(p.cutoff) + DAY - 1);
  return { from, until: end < from ? from : end < until ? end : until };
}
export const contains = (r: Days, d: string) => r.from <= d && d < r.until;
export function days(r: Days) {
  const out: string[] = [];
  for (let d = r.from; d < r.until; d = next(d)) out.push(d);
  return out;
}
export function ranges(input: Day[]) {
  const out: Days[] = [];
  for (const d of [...new Set(input)].sort()) {
    const last = out.at(-1);
    if (last?.until === d) last.until = next(d);
    else out.push({ from: d, until: next(d) });
  }
  return out;
}
export function quarters(period: Period) {
  const out: Days[] = [],
    r = windowOf(period);
  for (let from = r.from; from < r.until;) {
    const y = +from.slice(0, 4),
      m = +from.slice(5, 7);
    const boundary = dateOf(Date.UTC(y, Math.ceil(m / 3) * 3, 1) / 1000);
    const until = boundary < r.until ? boundary : r.until;
    out.push({ from, until });
    from = until;
  }
  return out;
}
export type Span = [number, number];
export function union(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of [...spans].sort(([x], [y]) => x - y)) {
    if (!(b > a)) continue;
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const total = (s: Span[]) => union(s).reduce((n, [a, b]) => n + b - a, 0);
export const clip = (s: Span[], a: number, b: number) =>
  union(s.map(([x, y]) => [Math.max(x, a), Math.min(y, b)]));
