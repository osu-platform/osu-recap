import { enrolled, of, resolveSlots } from "../core/snapshot.ts";
import { DAY, clip, contains, iso, stamp, total, windowOf } from "../core/time.ts";
import { campusTimeline } from "./seasonPass.js";

function covered(snapshot, source, day, verifiedDay = false) {
  return snapshot.parts.some(p => p.request.source === source && p.list !== "more" &&
    p.accepted.some(range => contains(range, day)) &&
    !p.issues.some(i => {
      // SCUD reports missing dates at page level. An accepted, closed day
      // with its own usable scale is not part of that gap.
      if (verifiedDay && !i.days && i.level === "restrict" &&
          (i.code === "gap" || i.code === "clipped")) return false;
      return i.level !== "info" && (!i.days || contains(i.days, day));
    }));
}

function daysInCampus(s) {
  if (!s?.facts || !s.period || !s.parts) return [];
  const { visits } = campusTimeline(s);
  const closed = new Set(of(s.facts, "day").filter(d => d.closed && d.scale === "usable" &&
    d.day < s.period.cutoff.slice(0, 10)).map(d => d.day));
  return [...visits].filter(([day, seconds]) => closed.has(day) && seconds > 0 &&
    covered(s, "scud", day, true) && enrolled(s.facts, day, s.scope.program));
}

export function shortestData(snapshot) {
  const days = daysInCampus(snapshot).sort(([a, x], [b, y]) => x - y || a.localeCompare(b));
  if (days.length < 2) return null;
  const [day, seconds] = days[0];
  const midnight = stamp(day);
  const visits = of(snapshot.facts, "visit").filter(v => v.end.at <= snapshot.period.cutoff)
    .map(v => [stamp(v.start.at), stamp(v.end.at)]);
  const spans = clip(visits, midnight, midnight + DAY);
  if (total(spans) !== seconds) return null;
  const first = spans[0][0], last = spans.at(-1)[1];
  const clock = t => iso(t).slice(11, seconds < 60 ? 19 : 16);
  // A clipped midnight boundary is not a recorded entry or exit.
  const ranges = spans.map(([a, b]) => [
    visits.some(([start]) => a === start) ? clock(a) : "",
    b < midnight + DAY && visits.some(([, end]) => b === end) ? clock(b) : "",
  ]);
  return { day, seconds, longest: days.at(-1)[1], count: days.filter(([, t]) => t === seconds).length,
    spans, first, last, ranges, start: ranges[0][0], end: ranges.at(-1)[1] };
}

function firstClass(s, day) {
  if (!covered(s, "schedule", day) || day >= s.period.cutoff.slice(0, 10)) return null;
  const members = of(s.facts, "membership").filter(m => m.active === "yes" &&
    (!s.scope.program || m.program === s.scope.program) &&
    (!m.from || m.from <= day) && (!m.until || day < m.until));
  const [member] = members;
  if (members.length !== 1 || member.certainty !== "confirmed" || !member.group) return null;
  const plan = of(s.facts, "lesson").filter(l => l.start.at.startsWith(day) &&
    l.program === member.program && l.group === member.group &&
    !["cancelled", "replaced"].includes(l.state));
  const { lessons, slots } = resolveSlots(s.facts, s.period);
  const first = lessons.find(l => plan.some(c => c.key === l.key));
  if (!first || first.state === "unknown" || first.end.at <= first.start.at) return null;
  for (const lesson of plan) {
    if (lesson.start.at > first.start.at) continue;
    const slot = slots.find(x => x.key === lesson.slot);
    if (lesson.issues.includes("conflict") || !slot || slot.inferred ||
        !["resolved", "excluded"].includes(slot.decision)) return null;
  }
  return first.start.at;
}

export function dawnData(s) {
  if (!s?.facts || !s.period || !s.parts) return null;
  const range = windowOf(s.period);
  const entries = of(s.facts, "edge").filter(e => {
    const day = e.time.at.slice(0, 10);
    return e.direction === "in" && !e.issues.length && e.time.at < s.period.cutoff &&
      contains(range, day) && enrolled(s.facts, day, s.scope.program) && covered(s, "scud", day);
  }).map(e => e.time.at).sort((a, b) => a.slice(11).localeCompare(b.slice(11)) || a.localeCompare(b));
  if (!entries.length) return null;
  const at = entries[0], day = at.slice(0, 10);
  const start = firstClass(s, day);
  return { day, clock: at.slice(11, 16), lead: start > at ? stamp(start) - stamp(at) : null,
    days: new Set(entries.map(t => t.slice(0, 10))).size };
}

export function weekdayData(snapshot) {
  const days = daysInCampus(snapshot);
  const totals = Array(7).fill(0);
  const frames = [totals.slice()];
  for (const [day, seconds] of days) {
    totals[(new Date(day).getUTCDay() + 6) % 7] += seconds;
    frames.push(totals.slice());
  }
  const ranks = [...new Set(totals.filter(Boolean))].sort((a, b) => b - a);
  const indices = value => totals.flatMap((t, i) => t === value ? [i] : []);
  if (totals.filter(Boolean).length < 2) return null;
  return { frames, totals, best: ranks[0], leaders: indices(ranks[0]), next: indices(ranks[1]) };
}
