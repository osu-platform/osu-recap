import { inspect } from "../core/html.ts";
import { resolveSlots } from "../core/snapshot.ts";
import { clip, stamp, total, union } from "../core/time.ts";

const regular = /^(пз|практика|лк|лекция|lecture|лб)$/i;
const named = name => name && !/^(subject\d+|unknown|other|без названия|неизвестно|[-—?]+)$/i.test(name);

function attended(lesson, visits) {
  if (!regular.test(lesson.format?.trim()) || lesson.modality === "online") return false;
  const start = stamp(lesson.start.at), end = stamp(lesson.end.at);
  if (!(end > start)) return false;
  // Same target-building threshold as presence.threshold. Never replace
  // a negative or inconsistent journal scale with time elsewhere on campus.
  if (lesson.segments?.length) {
    if (lesson.gates !== "yes" || lesson.modality !== "onsite") return false;
    const scale = inspect(lesson.segments, start, end);
    return !scale.issues.length && 4 * total(scale.spans("target")) >= 3 * (end - start);
  }
  if (lesson.origin === "attendance" && lesson.reported &&
      4 * lesson.reported.seconds < 3 * (end - start)) return false;
  return 4 * total(clip(visits, start, end)) >= 3 * (end - start);
}

export function gapData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period, parts = [] } = snapshot;
  const coverage = parts.filter(p => ["schedule", "attendance"].includes(p.request.source))
    .flatMap(p => p.accepted);
  const visits = union(facts.filter(f => f.kind === "visit" && !f.issues?.length &&
    f.end.at <= period.cutoff).map(v => [stamp(v.start.at), stamp(v.end.at)]));
  const { lessons, slots } = resolveSlots(facts, period);
  // Overlaps removed by resolveSlots and undecided variants block only
  // the affected interval. Excluded subgroups do not block anything.
  const unknown = new Set(slots.filter(s => ["ambiguous", "conflict"].includes(s.decision))
    .flatMap(s => s.candidates));
  const blocked = union(facts.filter(f => f.kind === "lesson" && unknown.has(f.key))
    .map(l => [stamp(l.start.at), stamp(l.end.at)]));

  let best, count = 0, sum = 0;
  // Find neighbours before checking attendance, including missed classes,
  // consultations and controls in the ordered timetable.
  for (let i = 1; i < lessons.length; i++) {
    const left = lessons[i - 1], right = lessons[i];
    const from = left.end.at, to = right.start.at, date = to.slice(0, 10);
    if (!left.start.at.startsWith(date) || !from.startsWith(date) ||
        !coverage.some(c => c.from <= date && date < c.until)) continue;
    const minutes = Math.floor((stamp(to) - stamp(from)) / 60);
    if (minutes < 60 || clip(blocked, stamp(left.start.at), stamp(right.end.at)).length ||
        !attended(left, visits) || !attended(right, visits)) continue;
    count++;
    sum += minutes;
    if (!best || minutes > best.minutes) best = {
      date, from: from.slice(11, 16), to: to.slice(11, 16), minutes,
      before: left.subject?.trim(), after: right.subject?.trim(),
    };
  }
  return best && named(best.before) && named(best.after) ? { ...best, count, total: sum } : null;
}
