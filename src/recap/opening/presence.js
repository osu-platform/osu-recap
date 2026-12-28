import { resolveSlots } from "../core/snapshot.ts";
import { attendanceSummary } from "./attendance.js";

function counts(snapshot) {
  const { total, known, attended } = attendanceSummary(snapshot);
  if (!known) return null;
  // Never round a non-perfect fraction up to 100%.
  const percent = attended === known ? 100 : Math.min(99, Math.round(100 * attended / known));
  return { total, known, attended, unknown: total - known, percent };
}

export function presenceData(snapshot) {
  return counts(snapshot);
}

export function subjectPresenceData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period } = snapshot;
  const memberships = facts.filter(f => f.kind === "membership");
  const groups = new Map();
  // Resolve competing subgroups across the entire schedule before grouping.
  for (const lesson of resolveSlots(facts, period).lessons) {
    const subject = lesson.subject?.replace(/\s+/g, " ").trim();
    if (!subject || /^(subject\d+|unknown|other|без названия|неизвестно|[-—?]+)$/i.test(subject)) continue;
    const key = subject.toLowerCase();
    if (!groups.has(key)) groups.set(key, { subject, rows: [] });
    // Preserve the selected row when attendanceSummary resolves this subset.
    groups.get(key).rows.push({ ...lesson, subgroup: null, common: "yes" });
  }
  const ranked = [];
  for (const { subject, rows } of groups.values()) {
    const data = counts({ facts: [...memberships, ...rows], period });
    if (data?.known >= 5 && data.known >= data.unknown && data.attended)
      ranked.push({ subject, ...data });
  }
  ranked.sort((a, b) => b.attended * a.known - a.attended * b.known ||
    b.attended - a.attended || a.unknown - b.unknown ||
    a.subject.localeCompare(b.subject, "ru"));
  return ranked.length ? ranked.slice(0, 3) : null;
}
