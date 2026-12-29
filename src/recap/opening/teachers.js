import { resolveSlots } from "../core/snapshot.ts";

function factFor(rows, field, label) {
  const best = Math.max(0, ...rows.map(row => row[field]));
  const winners = rows.filter(row => row[field] === best);
  if (best < 2 || winners.length !== 1 || !winners[0].name) return "";
  return winners[0].name + " · " + label + " — " + best;
}

const formats = new Map([
  ["пз", "Практика"], ["практика", "Практика"], ["лб", "Лабораторная"],
  ["лк", "Лекция"], ["лекция", "Лекция"], ["lecture", "Лекция"],
]);
const unique = values => [...new Set(values)];
const byRank = (a, b) => b.count - a.count || a.name.localeCompare(b.name, "ru");
const results = new WeakMap();

function termOf(l, terms) {
  const day = l.start.at.slice(0, 10);
  const term = terms.find(t => t.program === l.program && t.days.from <= day && day < t.days.until);
  if (term) return "Семестр " + term.term;
  const month = Number(day.slice(5, 7));
  const year = Number(day.slice(0, 4));
  return month >= 2 && month < 8 ? "Весна " + year : "Осень " + (year - Number(month === 1));
}

// Keep the timetable intact. Each alternative assigns teacher IDs to its own slots.
function prepare({ facts, period }) {
  const { lessons, slots, suggestions } = resolveSlots(facts, period);
  const terms = facts.filter(t => t.kind === "term" && t.days && t.evidence === "official");
  const byKey = new Map(facts.filter(l => l.kind === "lesson").map(l => [l.key, l]));
  const bySlot = new Map(slots.map(s => [s.key, s]));
  const selected = new Map(lessons.map(l => [l.slot, l]));
  const fixed = [];
  const groups = new Map();
  const split = new Set();
  const format = l => formats.get(l.format?.trim().toLowerCase());
  const assignments = facts.filter(f => f.kind === "assignment" && !f.issues.includes("conflict"));
  for (const series of suggestions) {
    if (!["unknown", "teacher"].includes(series.reason) || series.options.length < 2) continue;
    for (const id of series.slots) {
      const slot = bySlot.get(id);
      if (slot.decision === "conflict" || slot.inferred === "attendance") continue;
      const chosen = selected.get(id);
      if (chosen && assignments.some(a => a.program === chosen.program && a.group === chosen.group &&
        a.subject === chosen.subject && a.subgroup === chosen.subgroup &&
        (!a.format || a.format === chosen.format) && (!a.slotKeys || a.slotKeys.includes(id)) &&
        a.days.from <= chosen.start.at.slice(0, 10) && chosen.start.at.slice(0, 10) < a.days.until)) continue;
      const rows = slot.candidates.map(key => byKey.get(key)).filter(format);
      if (!rows.length) continue;
      const key = JSON.stringify([series.options[0].variants, format(rows[0])]);
      if (!groups.has(key)) groups.set(key, { rows: [], split: true });
      groups.get(key).rows.push(...rows);
      split.add(id);
    }
  }
  for (const l of lessons) {
    if (!format(l) || split.has(l.slot)) continue;
    const ids = unique(l.teachers).sort();
    if (ids.length < 2) {
      fixed.push(l);
      continue;
    }
    const key = JSON.stringify([l.program, l.group, termOf(l, terms), l.subject, format(l), ids]);
    if (!groups.has(key)) groups.set(key, { rows: [], split: false });
    groups.get(key).rows.push(l);
  }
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
  const questions = [];
  for (const [key, group] of groups) {
    const { rows } = group;
    const subjects = unique(rows.map(l => l.subject));
    const options = [];
    if (group.split) {
      const lanes = new Map();
      for (const l of rows) {
        const lane = JSON.stringify([l.subject, l.subgroup]);
        if (!lanes.has(lane)) lanes.set(lane, new Map());
        const times = lanes.get(lane);
        const prior = times.get(l.slot);
        times.set(l.slot, { ...l, teachers: unique([...(prior?.teachers ?? []), ...l.teachers]) });
      }
      for (const times of lanes.values()) {
        const list = [...times.values()];
        const ids = unique(list.flatMap(l => l.teachers));
        const label = ids.map(id => names.get(id)).filter(Boolean).join(", ");
        const prefix = subjects.length > 1 ? list[0].subject + " · " : "";
        options.push({ id: JSON.stringify([list[0].subject, list[0].subgroup, ids.sort()]),
          label: prefix + (label ? label + " · " : "") + "№ " + list[0].subgroup, list });
      }
    } else {
      for (const id of unique(rows[0].teachers)) {
        options.push({ id: "teacher:" + id, label: names.get(id), list: rows.map(l => ({ ...l, teachers: [id] })) });
      }
      options.push({ id: "joint", label: "Вели вместе", list: rows });
    }
    const original = unique(rows.map(l => selected.get(l.slot))).filter(Boolean);
    if (options.length < 2 || !rows.some(l => l.teachers.length)) {
      fixed.push(...original);
      continue;
    }
    const subject = subjects.length > 1 ? "Выбор подгруппы" : subjects[0] || "Занятие";
    questions.push({ key, subject: subject[0].toUpperCase() + subject.slice(1),
      detail: format(rows[0]) + " · " + termOf(rows[0], terms), options, original });
  }
  return { questions, fixed, names, lessons, earlier };
}

function counts(lessons) {
  const result = new Map();
  for (const l of lessons) {
    for (const id of unique(l.teachers)) result.set(id, (result.get(id) ?? 0) + 1);
  }
  return result;
}

// Independent minima can be impossible together (one of two teachers must take
// a whole course). Branch only on options that could affect the third place.
function canPlace(candidate, possible, lower, alternatives) {
  const rivals = possible.filter(r => r.id !== candidate.id && byRank(r, candidate) < 0);
  if (rivals.length < 3) return true;
  const required = rivals.map(r => lower.get(r.id) - candidate.count);
  const ahead = (gap, i) => gap > 0 || (gap === 0 && rivals[i].name.localeCompare(candidate.name, "ru") < 0);
  if (required.filter(ahead).length >= 3) return false;
  const choices = [];
  for (const options of alternatives) {
    const best = Math.max(...options.map(m => m.get(candidate.id) ?? 0));
    const minima = rivals.map(r => Math.min(...options.map(m => m.get(r.id) ?? 0)));
    const deltas = options.map(m => rivals.map((r, i) =>
      (m.get(r.id) ?? 0) - minima[i] + best - (m.get(candidate.id) ?? 0)));
    // If one choice attains all bounds, no other answer helps this candidate more.
    if (!deltas.some(row => row.every(x => x === 0))) choices.push(deltas);
  }
  function search(gaps, index) {
    if (gaps.filter(ahead).length >= 3) return false;
    if (index === choices.length) return true;
    return choices[index].some(row => search(gaps.map((gap, i) => gap + row[i]), index + 1));
  }
  return search(required, 0);
}

function ranking(plan, answers, review = false) {
  const { questions, fixed, names } = plan;
  const known = [...fixed];
  const pending = [];
  for (const q of questions) {
    const answer = q.options[answers.get(q.key)];
    if (answer) known.push(...answer.list);
    else pending.push(q);
  }
  const lower = counts(known), upper = new Map(lower);
  const changes = new Map();
  const scenarios = [];
  for (const q of pending) {
    const alternatives = q.options.map(o => counts(o.list));
    scenarios.push(alternatives);
    const ids = unique(alternatives.flatMap(m => [...m.keys()]));
    const variable = [];
    for (const id of ids) {
      const values = alternatives.map(m => m.get(id) ?? 0);
      const min = Math.min(...values), max = Math.max(...values);
      if (min !== max) variable.push(id);
      lower.set(id, (lower.get(id) ?? 0) + min);
      upper.set(id, (upper.get(id) ?? 0) + max);
    }
    changes.set(q, variable);
  }
  // An exact count alone is insufficient if an unresolved rival could pass it.
  const possible = [...upper].map(([id, count]) => ({ id, count, name: names.get(id) ?? "" })).sort(byRank);
  const leaders = [];
  for (const row of possible.slice(0, 3)) {
    if (!row.name || row.count !== lower.get(row.id)) break;
    leaders.push({ name: row.name, count: row.count });
  }
  const eligible = new Map();
  const relevant = !review ? [] : pending.filter(q => q.options.every(o => o.label) &&
    changes.get(q).some(id => {
      const candidate = possible.find(r => r.id === id);
      if (!eligible.has(id)) eligible.set(id, candidate.name && canPlace(candidate, possible, lower, scenarios));
      return eligible.get(id);
    }));
  // Skipping must not add teachers from alternative subgroups to the original total.
  const total = new Set([...known, ...pending.flatMap(q => q.original)]
    .flatMap(l => l.teachers)).size;
  const fact = pending.length ? "" : teacherFact(known, plan);
  return { relevant, data: leaders.length ? { total, leaders, fact } : null };
}

export function teacherReview(snapshot) {
  const plan = prepare(snapshot);
  const { relevant } = ranking(plan, new Map(), true);
  return {
    questions: relevant.map(({ key, subject, detail, options }) =>
      ({ key, subject, detail, labels: options.map(o => o.label), ids: options.map(o => o.id) })),
    resolve(answers = new Map()) {
      const derived = { ...snapshot };
      results.set(derived, ranking(plan, answers).data);
      return derived;
    },
  };
}

export function teacherData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  if (results.has(snapshot)) return results.get(snapshot);
  return ranking(prepare(snapshot), new Map()).data;
}

function teacherFact(known, { names, earlier, lessons }) {
  const teachers = new Map();
  const starts = new Map();
  for (const l of [...lessons, ...known]) {
    const day = l.start.at.slice(0, 10);
    if (!starts.has(day) || starts.get(day) > l.start.at) starts.set(day, l.start.at);
  }
  for (const l of known) {
    const day = l.start.at.slice(0, 10);
    const first = l.start.at === starts.get(day) && (!earlier.has(day) || earlier.get(day) > l.start.at);
    for (const id of new Set(l.teachers)) {
      const row = teachers.get(id) ?? { name: names.get(id), first: 0, subjects: new Set() };
      if (first) row.first++;
      const subject = l.subject?.trim().toLowerCase();
      if (subject && !/^(subject\d+|unknown|other|без названия|неизвестно|[-—?]+)$/.test(subject))
        row.subjects.add(subject);
      teachers.set(id, row);
    }
  }
  const rows = [...teachers.values()].map(row => ({ ...row, range: row.subjects.size }));
  return factFor(rows, "first", "первых пар") || factFor(rows, "range", "дисциплин");
}
