import { inspect } from "../core/html.ts";
import { enrolled, resolveSlots } from "../core/snapshot.ts";
import { contains, days, ranges, stamp, total, windowOf } from "../core/time.ts";

const regular = /^(пз|практика|лк|лекция|lecture|лб)$/i;

function presence(lesson) {
  if (lesson.origin !== "attendance" || lesson.modality !== "onsite" ||
      lesson.gates !== "yes" || !lesson.segments?.length) return null;
  const start = stamp(lesson.start.at), end = stamp(lesson.end.at);
  if (!(end > start)) return null;
  const scale = inspect(lesson.segments, start, end);
  if (scale.issues.length) return null;
  const target = scale.spans("target");
  const attended = 4 * total(target) >= 3 * (end - start);
  return { attended, onTime: attended && target.some(([a,b]) => a === start && b > a) };
}

function classes(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return { rows: [], slots: [] };
  const { facts, period } = snapshot;
  const { lessons, slots } = resolveSlots(facts, period);
  const terms = facts.filter(f => f.kind === "term" && f.evidence === "official" && f.days);
  const rows = lessons.filter(l => regular.test(l.format?.trim())).map(l => {
    const at = l.start.at, date = at.slice(0,10);
    const term = terms.find(t => t.program === l.program && contains(t.days, date));
    const month = (term?.days.from ?? date).slice(5,7);
    const autumn = month >= (term ? "08" : "09");
    const semester = term ?? date.slice(0,4) + (autumn ? "-09" : "-01");
    return { at, date, semester, autumn, mark: presence(l) };
  });
  return { rows, slots };
}

function summary(rows) {
  return {
    total: rows.length,
    known: rows.filter(r => r.mark).length,
    attended: rows.filter(r => r.mark?.attended).length,
  };
}

export function attendanceSummary(snapshot) {
  return summary(classes(snapshot).rows);
}

export function earlyData(snapshot) {
  const { rows, slots } = classes(snapshot);
  if (!rows.length) return null;
  // resolveSlots sorts by start. A later class never changes the day's start.
  const starts = rows.filter((r, i) => r.date !== rows[i - 1]?.date);
  const early = starts.filter(r => r.at.slice(11) === "08:00:00");
  const later = starts.filter(r => r.at.slice(11) > "08:00:00").length;
  const afternoon = starts.filter(r => r.at.slice(11) >= "13:00:00");
  const count = starts.length;
  const covered = new Set((snapshot.parts ?? [])
    .filter(p => ["attendance", "schedule"].includes(p.request.source))
    .flatMap(p => p.accepted.flatMap(days)));
  const partial = slots.some(s => ["ambiguous", "conflict"].includes(s.decision)) ||
    days(windowOf(snapshot.period)).some(d => !covered.has(d) && enrolled(snapshot.facts, d, snapshot.scope?.program));
  const variant = afternoon.length >= 3 && afternoon.length * 2 > count ? "afternoon"
    : !early.length ? (partial || rows.some(r => r.at.slice(11) === "08:00:00") ? "usual" : "none")
    : early.length * 10 <= count ? "rare" : "early";

  const frequencies = new Map();
  for (const row of variant === "afternoon" ? afternoon : starts) {
    const time = row.at.slice(11, 16);
    frequencies.set(time, (frequencies.get(time) ?? 0) + 1);
  }
  const frequency = Math.max(...frequencies.values());
  const times = [...frequencies.keys()].filter(t => frequencies.get(t) === frequency).sort();
  const autumn = early.filter(r => r.autumn).length;
  const compare = snapshot.period.mode !== "term" && snapshot.period.terms?.length !== 1 &&
    starts.some(r => !r.autumn && r.date.slice(5, 7) !== "01") &&
    starts.some(r => r.autumn && r.date.slice(5, 7) !== "01");
  return { variant, days: count, later, afternoon: afternoon.length, frequency, times, partial,
    ...summary(early), spring: early.length - autumn, autumn, compare,
    onTime: early.filter(r => r.mark?.onTime).length };
}

export function streakData(snapshot) {
  const { rows, slots } = classes(snapshot);
  if (rows.length < 2) return null;
  const unresolved = new Set(slots.filter(s => ["ambiguous","conflict"].includes(s.decision))
    .flatMap(s => s.candidates));
  const barriers = snapshot.facts.filter(f => f.kind === "lesson" && unresolved.has(f.key))
    .map(l => l.start.at).sort();
  // Adjacent journal responses form one continuous interval, including weekends.
  const coverage = ranges((snapshot.parts ?? []).filter(p => p.request.source === "attendance")
    .flatMap(p => p.accepted.flatMap(days)));
  let best = null, run, previous, barrier = 0;
  for (const row of rows) {
    const { date, at, semester, mark } = row;
    while (barrier < barriers.length && barriers[barrier] <= at) barrier++;
    const interval = coverage.find(c => contains(c, date));
    if (!mark?.attended || !interval) {
      run = null;
      continue;
    }
    if (!run || previous.semester !== semester || run.from < interval.from ||
        (barrier && barriers[barrier - 1] >= previous.at)) {
      run = { count: 1, days: 1, from: date, to: date };
    } else {
      run.count++;
      if (run.to !== date) run.days++;
      run.to = date;
      if (run.count > (best?.count ?? 1)) best = { ...run };
    }
    previous = row;
  }
  return best;
}
