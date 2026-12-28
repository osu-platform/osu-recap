import { enrolled, resolveSlots } from "../core/snapshot.ts";
import { DAY, days, stamp, windowOf } from "../core/time.ts";

const formats = new Map([
  ["пз", 0], ["практика", 0], ["лк", 1], ["лекция", 1],
  ["lecture", 1], // product/sample.mjs
  ["лб", 2],
]);

function studyPeriod(period, first, last, hasFebruary) {
  const { from, until } = period.bounds;
  const year = Number(from.slice(0,4));
  const calendar = period.mode === "calendar" && from === year+"-01-01" &&
    until === (year+1)+"-01-01";
  if (calendar && hasFebruary && last >= year+"-09") return "за "+year+" год";

  // An official autumn term can include the following January.
  const autumnTerm = period.mode === "term" && period.calendar === "official" &&
    from.startsWith(year+"-09") && until >= year+"-12-01" && until <= (year+1)+"-03-01";
  const autumnOnly = calendar && first === year+"-09" && last >= year+"-11";
  return autumnTerm || autumnOnly ? "за осенний семестр" : "по расписанию";
}

export function studyData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period, parts = [], scope } = snapshot;
  const { lessons, slots } = resolveSlots(facts, period);
  const rows = ["Практики", "Лекции", "Лабораторные"].map(label => ({ label, count: 0 }));
  const subjects = new Map();
  const weeks = [];
  let firstMonth, lastMonth;
  let hasFebruary = false;
  let seconds = 0, unknown = 0, total = 0;
  for (const lesson of lessons) {
    const type = formats.get(lesson.format?.trim().toLowerCase());
    if (type === undefined) continue;
    // resolveSlots sorts by start. Only regular classes establish the period.
    lastMonth = lesson.start.at.slice(0,7);
    firstMonth ??= lastMonth;
    if (lastMonth.endsWith("-02")) hasFebruary = true;
    const start = stamp(lesson.start.at);
    seconds += stamp(lesson.end.at) - start;
    const date = Math.floor(start / DAY);
    const day = (date + 3) % 7; // Monday = 0
    const monday = date - day;
    if (weeks.at(-1)?.monday !== monday)
      weeks.push({ monday, cells: [], heights: Array(7).fill(0) });
    const week = weeks.at(-1);
    week.cells.push({ day, slot: week.heights[day]++, type, index: rows[type].count++ });
    total++;
    const name = lesson.subject?.trim();
    if (!name || /^(?:subject\d+|unknown|other|без названия|неизвестно|[-—?]+)$/i.test(name)) {
      unknown++;
    } else {
      const key = name.toLowerCase();
      subjects.set(key, (subjects.get(key) ?? 0) + 1);
    }
  }
  if (!total) return null;
  const ranking = Array.from(subjects, ([name, count]) => ({
    name: name[0].toUpperCase() + name.slice(1), count,
  })).sort((a,b) => b.count - a.count || a.name.localeCompare(b.name, "ru"));
  const covered = new Set(parts.filter(p => ["attendance","schedule"].includes(p.request.source))
    .flatMap(p => p.accepted.flatMap(days)));
  const partial = slots.some(s => s.decision === "ambiguous" || s.decision === "conflict") ||
    days(windowOf(period)).some(d => !covered.has(d) && enrolled(facts, d, scope?.program));
  const canGuess = ranking.length > 1 && ranking[0].count > ranking[1].count + unknown;
  return { total, seconds, hours: Math.round(seconds / 3600), rows, weeks, partial,
    ranking, unknown, canGuess, periodLabel: studyPeriod(period, firstMonth, lastMonth, hasFebruary) };
}
