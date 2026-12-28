import type { Snapshot, Of } from './types.ts';
import { of, resolveSlots, variantKey, type Choice } from './snapshot.ts';
import { next } from './time.ts';

type Reason = 'unlabelled' | 'singleSubgroup' | 'parallel' | 'alternativeSubjects' | 'conflict';
type Question = {
  reason: Reason;
  slots: { key: string; start: string; end: string }[];
  options: Choice[];
};

// Inferred choices are recomputed from the snapshot. Only explicit corrections persist.
export function assignmentReview(s: Snapshot) {
  const lessons = new Map(of(s.facts, 'lesson').map((l) => [l.key, l]));
  const { slots, suggestions } = resolveSlots(s.facts, s.period);
  const reasons: Record<Reason, number> = {
    unlabelled: 0,
    singleSubgroup: 0,
    parallel: 0,
    alternativeSubjects: 0,
    conflict: 0,
  };
  const questions = new Map<string, Question>();
  let resolved = 0,
    observable = 0;
  let excluded = 0,
    estimated = 0;
  for (const slot of slots) {
    if (slot.decision === 'excluded') {
      excluded++;
      continue;
    }
    if (slot.inferred) estimated++;
    if (slot.selected) {
      resolved++;
      if (slot.observable === 'yes') observable++;
      continue;
    }
    const rows = slot.candidates.map((key) => lessons.get(key)!);
    const first = rows[0];
    const variants = variantKey(rows);
    const distinct = new Map<string, Of<'lesson'>>();
    for (const row of rows)
      distinct.set(JSON.stringify([row.subject, row.format, row.subgroup]), row);
    const reason =
      slot.decision === 'conflict' ||
      !first.group ||
      !rows.every((l) => l.group === first.group && l.program === first.program) ||
      (distinct.size === 1 && new Set(rows.map((l) => l.room)).size > 1)
        ? 'conflict'
        : distinct.size === 1
          ? first.subgroup
            ? 'singleSubgroup'
            : 'unlabelled'
          : new Set(rows.map((l) => l.subject)).size === 1
            ? 'parallel'
            : 'alternativeSubjects';
    reasons[reason]++;
    const id = JSON.stringify([first.program, first.group, reason, variants]);
    let question = questions.get(id);
    if (!question) {
      const options: Choice[] =
        reason === 'conflict'
          ? []
          : [...distinct.entries()]
              .sort(([a], [b]) => a.localeCompare(b))
              .flatMap(([, l]) =>
                l.common === 'yes'
                  ? []
                  : [
                      {
                        profile: s.scope.profile,
                        program: l.program,
                        group: l.group,
                        format: l.format,
                        subject: l.subject,
                        subgroup: l.subgroup ?? '',
                        variants,
                        slotKeys: [],
                        days: {
                          from: l.start.at.slice(0, 10),
                          until: next(l.start.at.slice(0, 10)),
                        },
                      },
                    ],
              );
      question = { reason, slots: [], options };
      questions.set(id, question);
    }
    question.slots.push({ key: slot.key, start: first.start.at, end: first.end.at });
  }
  for (const q of questions.values()) {
    q.slots.sort((a, b) => a.start.localeCompare(b.start) || a.key.localeCompare(b.key));
    for (const option of q.options) {
      option.slotKeys = q.slots.map((slot) => slot.key);
      option.days = {
        from: q.slots[0].start.slice(0, 10),
        until: next(q.slots.at(-1)!.start.slice(0, 10)),
      };
    }
  }
  const choices: Choice[] = of(s.facts, 'assignment')
    .filter((a) => a.via === 'choice')
    .map(({ program, group, subject, subgroup, days, format, profile, slotKeys, variants }) => ({
      program,
      group,
      subject,
      subgroup,
      days: { ...days },
      format,
      profile,
      slotKeys: slotKeys?.slice(),
      variants,
    }));
  return {
    choices,
    total: slots.length,
    resolved,
    observable,
    excluded,
    estimated,
    suggestions: suggestions.map((item) => ({
      ...item,
      options: item.options.map((o) => ({ ...o, profile: s.scope.profile })),
    })),
    unresolved: slots.length - resolved - excluded,
    reasons,
    questions: [...questions.values()].sort(
      (a, b) =>
        a.slots[0].start.localeCompare(b.slots[0].start) ||
        a.slots[0].key.localeCompare(b.slots[0].key),
    ),
  };
}
