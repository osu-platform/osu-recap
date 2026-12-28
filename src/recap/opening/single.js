import { resolveSlots } from "../core/snapshot.ts";
import { contains } from "../core/time.ts";
import { attendanceSummary } from "./attendance.js";

export function singleData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period, parts = [] } = snapshot;
  const coverage = parts.filter(p => ["attendance", "schedule"].includes(p.request.source))
    .flatMap(p => p.accepted);
  const { lessons, slots } = resolveSlots(facts, period);
  const unresolved = new Set(slots.filter(s => ["conflict", "ambiguous"].includes(s.decision))
    .flatMap(s => s.candidates));
  const blocked = new Set(facts.filter(f => f.kind === "lesson" &&
    (f.issues.includes("conflict") || unresolved.has(f.key))).map(f => f.start.at.slice(0, 10)));

  const days = [];
  // Count every selected slot before filtering by format or presence.
  const byDay = new Map();
  for (const lesson of lessons) {
    const date = lesson.start.at.slice(0, 10);
    byDay.set(date, byDay.has(date) ? null : lesson);
  }
  for (const [date, lesson] of byDay) {
    if (!lesson || blocked.has(date) || date >= period.cutoff.slice(0, 10) ||
        !coverage.some(range => contains(range, date))) continue;
    // The subgroup was resolved above. Evaluate only this selected row.
    const selected = { ...lesson, subgroup: null, common: "yes" };
    if (attendanceSummary({ period, facts: [selected] }).attended) days.push(lesson.start.at);
  }
  if (!days.length) return null;
  const saturday = days.filter(at => new Date(at.slice(0, 10)).getUTCDay() === 6).length;
  const early = days.filter(at => at.slice(11) === "08:00:00").length;
  const count = days.length;
  const plural = new Intl.PluralRules("ru");
  const word = { one: "день", few: "дня" }[plural.select(count)] ?? "дней";
  const times = saturday || early;
  const unit = plural.select(times) === "few" ? "раза" : "раз";
  const detail = times ? `${times} ${unit} — ${saturday ? "в субботу" : "к 8 утра"}` : "";
  return { days, count, value: `${count} ${word}`, detail };
}
