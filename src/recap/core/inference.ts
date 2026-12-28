import type { Fact, Of, Period } from './types.ts';
import { inspect } from './html.ts';
import { contains, next, stamp, total } from './time.ts';
import type { Choice } from './snapshot.ts';

type Lesson = Of<'lesson'>;
type Reason = 'attendance' | 'teacher' | 'schedule' | 'choice' | 'shared' | 'unknown' | 'conflict';
export type Suggestion = {
  options: Choice[];
  selected: number;
  reason: Reason;
  important: boolean;
  slots: string[];
};
type Pick = { rows: Lesson[]; reason: Reason; excluded?: boolean; shared?: boolean };
const subject = (l: Lesson) => l.subject.replace(/\s*\((зач|диф\.з|экз|конс\.|кур\.р)\)$/i, '');
const lane = (l: Lesson) => JSON.stringify([subject(l), l.subgroup]);
const semester = (date: string) => {
  const month = Number(date.slice(5, 7));
  return Number(date.slice(0, 4)) * 2 + (month === 1 ? -1 : month < 8 ? 0 : 1);
};
const unique = <T>(arr: T[]) => [...new Set(arr)];
function fraction(l: Lesson) {
  if (
    l.origin !== 'attendance' ||
    l.modality !== 'onsite' ||
    l.gates !== 'yes' ||
    !l.segments ||
    l.issues.length
  )
    return null;
  const start = stamp(l.start.at),
    end = stamp(l.end.at);
  const check = inspect(l.segments, start, end);
  if (check.issues.length || end <= start) return null;
  return total(check.spans('target')) / (end - start);
}

// Keep only the timetable facts common to all alternatives. Never assign
// an arbitrary teacher, room or presence interval to a student in a tie.
function common(rows: Lesson[]): Lesson {
  const first = rows[0];
  const same = (field: keyof Lesson) => rows.every((l) => l[field] === first[field]);
  const observed = rows.every(
    (l) => fraction(l) !== null && JSON.stringify(l.segments) === JSON.stringify(first.segments),
  );
  return {
    ...first,
    subgroup: null,
    teachers: first.teachers.filter((t) => rows.every((l) => l.teachers.includes(t))),
    room: same('room') ? first.room : null,
    building: same('building') ? first.building : null,
    subject: same('subject') ? first.subject : '',
    format: same('format') ? first.format : 'other',
    segments: observed ? first.segments : null,
    gates: observed ? 'yes' : 'unknown',
    reported: null,
  };
}

export function inferGroups(groups: Map<string, Lesson[]>, facts: Fact[], period: Period) {
  const picks = new Map<string, Pick>();
  const suggestions: Suggestion[] = [];
  const terms = facts.filter(
    (f): f is Of<'term'> => f.kind === 'term' && f.evidence === 'official' && !!f.days,
  );
  const controls = facts.filter(
    (f): f is Of<'control'> =>
      f.kind === 'control' && !f.issues.includes('conflict') && f.current !== 'no',
  );
  const assignments = facts.filter(
    (f): f is Of<'assignment'> => f.kind === 'assignment' && !f.issues.includes('conflict'),
  );
  const season = (l: Lesson) =>
    terms.find((t) => t.program === l.program && contains(t.days!, l.start.at.slice(0, 10)))
      ?.term ??
    (period.mode === 'term' && period.terms.length === 1 ? period.terms[0] : semester(l.start.at));
  const scope = (l: Lesson) => JSON.stringify([l.program, l.group, season(l)]);
  const course = (l: Lesson) => JSON.stringify([scope(l), subject(l)]);
  const split = new Set<string>();
  const formats = new Map<string, Set<string>>();
  const grouped: Lesson[][] = [];
  for (const rows of groups.values()) {
    for (const l of rows)
      if (l.subgroup) {
        split.add(JSON.stringify([course(l), l.format]));
        if (subject(l) === l.subject) {
          const set = formats.get(course(l)) ?? new Set<string>();
          set.add(l.format);
          formats.set(course(l), set);
        }
      }
    if (rows.every((l) => l.subgroup && l.group && scope(l) === scope(rows[0]))) grouped.push(rows);
  }
  for (const [slot, ls] of groups) {
    if (
      ls.every(
        (l) =>
          !l.subgroup &&
          l.common === 'unknown' &&
          l.group &&
          !split.has(JSON.stringify([course(l), l.format])),
      ) &&
      unique(ls.map((l) => JSON.stringify([l.subject, l.format, l.room]))).length === 1
    )
      picks.set(slot, { rows: ls, reason: 'schedule' });
  }
  // Join different weekdays of the same course and simultaneous elective
  // courses. An exam joins a teaching format only when that format is unique.
  const key = (l: Lesson) => {
    const fs = formats.get(course(l));
    const format = subject(l) !== l.subject && fs?.size === 1 ? [...fs][0] : l.format;
    return JSON.stringify([course(l), format]);
  };
  const sets = new Map<string, Set<string>>();
  for (const ls of grouped) {
    const keys = unique(ls.map(key));
    const joined = new Set(keys.flatMap((k) => [...(sets.get(k) ?? [k])]));
    for (const k of joined) sets.set(k, joined);
  }
  const blocks = new Map<Set<string>, Lesson[][]>();
  for (const rows of grouped) {
    const id = sets.get(key(rows[0]))!;
    const block = blocks.get(id) ?? [];
    block.push(rows);
    blocks.set(id, block);
  }
  for (const block of blocks.values()) {
    const all = block
      .flat()
      .sort((a, b) => a.start.at.localeCompare(b.start.at) || a.key.localeCompare(b.key));
    const first = all[0],
      from = first.start.at.slice(0, 10),
      until = next(all.at(-1)!.start.at.slice(0, 10));
    const variants = unique(all.map(lane)).sort();
    const signature =
      'series:' + JSON.stringify([scope(first), unique(all.map(key)).sort(), variants]);
    const slots = unique(all.map((l) => l.slot));
    const options: Choice[] = variants.map((v) => {
      const l = all.find((x) => lane(x) === v)!;
      return {
        program: l.program,
        group: l.group,
        subject: subject(l),
        subgroup: l.subgroup!,
        format: l.format,
        days: { from, until },
        variants: signature,
        slotKeys: slots,
      };
    });
    const registered = controls.filter(
      (c) => c.program === first.program && c.group === first.group,
    );
    const term = season(first);
    // Dated controls anchor semester numbers when the calendar has no term IDs.
    const anchors = unique(
      registered.flatMap((c) =>
        c.posted && c.term && /^\d+$/.test(c.term) ? [Number(c.term) - semester(c.posted)] : [],
      ),
    );
    const ids = unique(registered.map((c) => c.term));
    const currentUndated =
      anchors.length === 0 &&
      ids.length === 1 &&
      ids[0] &&
      /^\d+$/.test(ids[0]) &&
      term === semester(period.cutoff) &&
      Number(ids[0]) % 2 === term % 2;
    const sameTerm = registered.filter((c) =>
      typeof term === 'string'
        ? c.term === term
        : c.posted
          ? semester(c.posted) === term
          : currentUndated || (anchors.length === 1 && c.term === String(term + anchors[0])),
    );
    const stats = variants.map((v) => {
      const rows = all.filter((l) => lane(l) === v);
      const teachers = new Set(rows.flatMap((l) => l.teachers));
      const teacher = sameTerm.some(
        (c) => c.subject === subject(rows[0]) && c.teachers?.some((t) => teachers.has(t)),
      );
      const values = block.flatMap((ls) => {
        const same = ls.filter((l) => lane(l) === v);
        const scores = unique(same.map(fraction).filter((x): x is number => x !== null));
        if (scores.length !== 1) return [];
        // Simultaneous alternatives with identical signals add no preference.
        if (ls.some((l) => lane(l) !== v) && ls.every((l) => fraction(l) === scores[0])) return [];
        return [scores[0]];
      });
      const hits = values.filter((x) => x >= 0.5).length;
      const weight = values.reduce((sum, x) => sum + (x >= 0.25 ? x : 0), 0);
      return { v, teacher, hits, score: weight / (values.length + 2) };
    });
    const ranked = [...stats].sort((a, b) => b.score - a.score || b.hits - a.hits);
    const best = ranked[0];
    const strong = best.hits >= 2 && (!ranked[1] || best.score - ranked[1].score >= 0.04);
    const contenders = strong
      ? [best]
      : ranked.filter((x) => best.hits < 2 || best.score - x.score < 0.04);
    const matched = contenders.filter((x) => x.teacher);
    // For competing times use one provisional series instead of counting both.
    const distinctTimes = block.some(
      (ls) =>
        contenders.some((c) => ls.some((l) => lane(l) === c.v)) &&
        contenders.some((c) => !ls.some((l) => lane(l) === c.v)),
    );
    const size = (v: string) => block.filter((ls) => ls.some((l) => lane(l) === v)).length;
    const fallback = distinctTimes
      ? [...contenders].sort(
          (a, b) => b.score - a.score || b.hits - a.hits || size(b.v) - size(a.v),
        )[0]
      : undefined;
    const automatic = strong
      ? best
      : matched.length === 1
        ? matched[0]
        : variants.length === 1 && slots.length >= 2
          ? best
          : fallback;
    const manual = assignments.filter(
      (a) => a.variants === signature && a.group === first.group && a.program === first.program,
    );
    const chosen = unique(manual.map((a) => JSON.stringify([a.subject, a.subgroup])));
    const selected = chosen.length === 1 ? chosen[0] : automatic?.v;
    const reason: Reason =
      chosen.length > 1
        ? 'conflict'
        : chosen.length
          ? 'choice'
          : strong
            ? 'attendance'
            : matched.length === 1
              ? 'teacher'
              : fallback
                ? 'unknown'
                : automatic
                  ? 'schedule'
                  : 'unknown';
    const plausible = new Set(contenders.map((x) => x.v));
    const remaining = block.map((ls) => ls.filter((l) => plausible.has(lane(l))));
    const impact = remaining.filter(
      (ls) =>
        ls.length &&
        (unique(ls.map(lane)).length < plausible.size ||
          unique(ls.map(subject)).length > 1 ||
          unique(ls.map(fraction)).length > 1),
    ).length;
    if (variants.length > 1 || !automatic || manual.length)
      suggestions.push({
        options,
        slots,
        reason,
        selected: chosen.length > 1 ? -1 : variants.indexOf(selected ?? ''),
        important: reason === 'unknown' && impact >= 4,
      });
    for (const ls of block) {
      const l = ls[0];
      const answers = unique(
        manual
          .filter((a) => contains(a.days, l.start.at.slice(0, 10)) && a.slotKeys?.includes(l.slot))
          .map((a) => JSON.stringify([a.subject, a.subgroup])),
      );
      if (answers.length > 1) {
        picks.set(l.slot, { rows: [], reason: 'conflict' });
        continue;
      }
      const winner = answers[0] ?? automatic?.v;
      if (winner) {
        let rows = ls.filter((x) => lane(x) === winner);
        if (!answers.length && automatic === fallback && matched.length !== 1 && !best.hits)
          rows = rows.map((x) => ({
            ...x,
            segments: null,
            gates: 'unknown' as const,
            reported: null,
            teachers: [],
            room: null,
            building: null,
          }));
        picks.set(l.slot, {
          rows,
          reason: answers.length
            ? 'choice'
            : automatic === best && strong
              ? 'attendance'
              : matched.length === 1
                ? 'teacher'
                : 'schedule',
          excluded: !rows.length,
        });
      } else if (variants.length > 1) {
        const possible = ls.filter((x) => plausible.has(lane(x)));
        if (unique(possible.map(lane)).length === plausible.size)
          picks.set(l.slot, { rows: [common(possible)], reason: 'shared', shared: true });
      }
    }
  }
  return { picks, suggestions };
}
