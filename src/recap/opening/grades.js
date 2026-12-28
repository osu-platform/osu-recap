import { calculate } from "../core/metrics.ts";
import { contains, dateOf, stamp, windowOf } from "../core/time.ts";

function category(control) {
  const name = control.toLowerCase().replaceAll("ё", "е").replace(/[^а-я]/g, "");
  if (/экзамен|^экз$/.test(name)) return "exams";
  if (/диф.*з|зачетсоценкой|зачетдиф/.test(name)) return "graded";
  if (/курсов|^кур[рп]$|^к[рп]$/.test(name)) return "course";
  return "other";
}

function breakdown(snapshot, counts) {
  // Control is part of the core attempt key. Splitting by it keeps retakes together.
  const groups = new Map();
  for (const fact of snapshot.facts) {
    const kind = category(fact.control);
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push(fact);
  }
  const totals = new Map();
  const result = {};
  for (const [kind, facts] of groups) {
    if (!facts.some(f => f.final.type === "five")) continue;
    const rows = calculate({ ...snapshot, facts })["grade.distribution"].value ?? [];
    for (const { bucket, value } of rows) {
      if (!/^[2345]$/.test(bucket)) continue;
      totals.set(bucket, (totals.get(bucket) ?? 0) + value);
      result[kind] = (result[kind] ?? 0) + value;
    }
  }
  return ["2", "3", "4", "5"].every(k => totals.get(k) === counts.get(k)) ? result : null;
}

export function gradesData(snapshot) {
  const parts = snapshot.parts.filter(p => p.request.source === "progress");
  if (!parts.some(p => ["complete", "partial"].includes(p.status))) return null;

  const period = snapshot.period;
  const window = windowOf(period);
  const seen = new Set();
  const facts = snapshot.facts.filter(f => {
    if (f.kind !== "control") return false;
    if (snapshot.scope.program && f.program && f.program !== snapshot.scope.program) return false;
    // Keep competing attempts until core selects the current result.
    const key = JSON.stringify([f.program, f.term, f.subject, f.control, f.point,
      f.attempt, f.current, f.posted, f.final, f.issues.includes("conflict")]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(f => {
    const day = f.posted;
    if (!f.issues.includes("conflict") && day && Number.isFinite(stamp(day)) && dateOf(stamp(day)) === day &&
        contains(window, day)) return f;
    // An undated or out-of-period replacement must not revive an older grade.
    return { ...f, final: { type: "blank" } };
  });
  const report = { ...snapshot, facts, parts };
  const metrics = calculate(report);
  const distribution = metrics["grade.distribution"];
  if (distribution.stale || !distribution.value) return null;
  const counts = new Map(distribution.value.map(({ bucket, value }) => [bucket, value]));
  const grades = [5, 4, 3, 2].filter(n => counts.has(String(n)))
    .map(grade => ({ grade, count: counts.get(String(grade)) }));
  const credits = counts.get("pass") ?? null;
  if (!grades.length && !credits) return null;
  return { mean: metrics["grade.mean"].value, grades, credits, controls: breakdown(report, counts) };
}
