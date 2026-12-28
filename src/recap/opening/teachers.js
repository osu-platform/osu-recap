import { resolveSlots } from "../core/snapshot.ts";

const regular = /^(пз|практика|лк|лекция|lecture|лб)$/i;

function factFor(rows, field, label) {
  const best = Math.max(0, ...rows.map(row => row[field]));
  const winners = rows.filter(row => row[field] === best);
  if (best < 2 || winners.length !== 1 || !winners[0].name) return "";
  return winners[0].name + " · " + label + " — " + best;
}

export function teacherData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period } = snapshot;
  const { lessons, slots } = resolveSlots(facts, period);
  const names = new Map();
  const uncertain = new Set(slots.filter(s => ["ambiguous", "conflict"].includes(s.decision))
    .map(s => s.key));
  const earlier = new Map();
  for (const l of facts) {
    if (l.kind !== "lesson") continue;
    for (const [id, name] of Object.entries(l.teacherNames ?? {})) names.set(id, name);
    if (uncertain.has(l.slot)) {
      const day = l.start.at.slice(0, 10);
      if (!earlier.has(day) || earlier.get(day) > l.start.at) earlier.set(day, l.start.at);
    }
  }
  if (!names.size) return null;
  const teachers = new Map();
  let previousDay;
  for (const l of lessons) {
    const day = l.start.at.slice(0, 10);
    const first = day !== previousDay && (!earlier.has(day) || earlier.get(day) > l.start.at);
    previousDay = day;
    if (!regular.test(l.format?.trim())) continue;
    for (const id of new Set(l.teachers)) {
      const row = teachers.get(id) ?? { name: names.get(id), count: 0, first: 0, subjects: new Set() };
      row.count++;
      if (first) row.first++;
      const subject = l.subject?.trim().toLowerCase();
      if (subject && !/^(subject\d+|unknown|other|без названия|неизвестно|[-—?]+)$/.test(subject))
        row.subjects.add(subject);
      teachers.set(id, row);
    }
  }
  const rows = [...teachers.values()].map(row => ({ ...row, range: row.subjects.size }));
  const leaders = rows.filter(row => row.name)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru"))
    .slice(0, 3).map(({ name, count }) => ({ name, count }));
  if (!leaders.length) return null;
  const fact = factFor(rows, "first", "первых пар") || factFor(rows, "range", "дисциплин");
  return { total: rows.length, leaders, fact };
}
