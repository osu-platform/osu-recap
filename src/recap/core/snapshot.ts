import type { Coverage, Fact, Of, Parsed, Scope, Snapshot, Period } from './types.ts';
import { days, contains, dateOf, next, windowOf, ranges, stamp } from './time.ts';
import { schemaVersion, version } from './parse.ts';
import { inferGroups } from './inference.ts';
import { inspect } from './html.ts';

export function of<K extends Fact['kind']>(facts: Fact[], kind: K): Of<K>[] {
  return facts.filter((f) => f.kind === kind && !f.issues.includes('conflict')) as Of<K>[];
}
export function memberships(facts: Fact[], period: Period): Of<'membership'>[] {
  const orders = of(facts, 'order').filter((o) => o.action !== 'other');
  const out: Of<'membership'>[] = [];
  for (const program of new Set(orders.map((o) => o.program))) {
    const list = orders.filter((o) => o.program === program);
    const dated = list
      .filter((o) => o.effective)
      .sort((a, b) => a.effective!.localeCompare(b.effective!));
    const uncertain = list.length !== dated.length;
    for (const [i, o] of dated.entries()) {
      const from = o.effective!,
        until = dated[i + 1]?.effective ?? null;
      if (
        !['admit', 'restore', 'move'].includes(o.action) ||
        from >= period.cutoff ||
        from === until
      )
        continue;
      const conflict = uncertain || dated[i - 1]?.effective === from;
      out.push({
        kind: 'membership',
        program,
        group: o.group,
        from,
        until,
        active: conflict ? 'unknown' : 'yes',
        certainty: conflict ? 'unknown' : 'confirmed',
        evidence: [o.key],
        parts: o.parts,
        key: 'membership:' + o.key,
        identity: 'compound',
        issues: conflict ? ['unknownGroup'] : [],
      });
    }
  }
  return out;
}
export function enrolled(
  facts: Fact[],
  day: string,
  program: string | null = null,
  group: string | null = null,
) {
  const history = of(facts, 'membership').filter((m) => !program || m.program === program);
  if (!history.length || history.some((m) => m.certainty !== 'confirmed')) return true;
  if (
    history.every((m) => m.from && m.from > day) &&
    !of(facts, 'order').some((o) => o.action === 'admit' && (!program || o.program === program))
  )
    return true;
  return history.some(
    (m) =>
      (!m.from || m.from <= day) &&
      (!m.until || day < m.until) &&
      (!group || !m.group || group === m.group) &&
      m.active === 'yes',
  );
}
export const methodVersion = '4';
export function variantKey(ls: Of<'lesson'>[]) {
  return JSON.stringify(
    [...new Set(ls.map((l) => JSON.stringify([l.subject, l.format, l.subgroup, l.common])))].sort(),
  );
}
export function resolveSlots(facts: Fact[], period: Period) {
  const choices = of(facts, 'assignment');
  const candidates = of(facts, 'lesson').filter(
    (l) =>
      l.start.at >= period.bounds.from &&
      l.end.at <= period.cutoff &&
      l.end.at <= period.bounds.until + 'T00:00:00' &&
      l.state !== 'cancelled' &&
      l.state !== 'replaced' &&
      enrolled(facts, l.start.at.slice(0, 10), l.program, l.group),
  );
  const groups = new Map<string, Of<'lesson'>[]>();
  for (const l of candidates) {
    const group = groups.get(l.slot) ?? [];
    group.push(l);
    groups.set(l.slot, group);
  }
  const { picks, suggestions } = inferGroups(groups, facts, period);
  const out: Of<'slot'>[] = [];
  const selected: Of<'lesson'>[] = [];
  for (const [key, ls] of groups) {
    const signature = variantKey(ls);
    const chosen = ls.filter((l) =>
      choices.some(
        (a) =>
          a.program === l.program &&
          a.group === l.group &&
          a.subject === l.subject &&
          (!a.format || a.format === l.format) &&
          (!a.slotKeys || a.slotKeys.includes(l.slot)) &&
          (!a.variants || a.variants === signature) &&
          (l.subgroup
            ? a.subgroup === l.subgroup
            : !!a.slotKeys && !!a.variants && a.subgroup === '' && l.common === 'unknown') &&
          contains(a.days, l.start.at.slice(0, 10)),
      ),
    );
    const auto = chosen.length ? undefined : picks.get(key);
    const pool = chosen.length
      ? chosen
      : auto
        ? auto.rows
        : ls.filter((l) => !l.subgroup && l.common === 'yes');
    const distinct = new Set(
      pool.map((l) => JSON.stringify([l.subject, l.format, l.room, l.subgroup])),
    );
    const journals = pool.filter((x) => x.origin === 'attendance');
    const conflict =
      auto?.reason === 'conflict' ||
      (chosen.length > 0 && distinct.size > 1) ||
      (journals.length > 1 &&
        new Set(journals.map((j) => JSON.stringify([j.gates, j.modality, j.segments]))).size > 1);
    const pick =
      distinct.size === 1 && !conflict && (chosen.length || auto || pool.length === ls.length)
        ? [...(journals.length ? journals : pool)].sort((a, b) => a.key.localeCompare(b.key))[0]
        : null;
    if (pick) {
      const teachers = [...new Set(pool.flatMap((l) => l.teachers))].sort();
      selected.push({ ...pick, teachers });
    }
    const observable =
      pick &&
      pick.modality === 'onsite' &&
      pick.gates === 'yes' &&
      pick.segments &&
      !inspect(pick.segments, stamp(pick.start.at), stamp(pick.end.at)).issues.length;
    out.push({
      key,
      kind: 'slot',
      identity: 'compound',
      candidates: ls.map((l) => l.key),
      selected: pick?.key ?? null,
      evidence: pool.map((l) => l.key),
      inferred:
        auto && auto.reason !== 'choice' && auto.reason !== 'unknown' && auto.reason !== 'conflict'
          ? auto.reason
          : undefined,
      decision: auto?.excluded
        ? 'excluded'
        : pick
          ? 'resolved'
          : conflict
            ? 'conflict'
            : 'ambiguous',
      observable: observable ? 'yes' : 'unknown',
      parts: [...new Set(ls.flatMap((l) => l.parts))],
      issues: pick || auto?.excluded ? [] : [conflict ? 'conflict' : 'subgroup'],
    });
  }
  selected.sort((a, b) => a.start.at.localeCompare(b.start.at));
  const conflicts = new Set<string>();
  for (let i = 0; i < selected.length; i++)
    for (let j = i + 1; j < selected.length && selected[j].start.at < selected[i].end.at; j++) {
      conflicts.add(selected[i].slot);
      conflicts.add(selected[j].slot);
    }
  for (const s of out)
    if (conflicts.has(s.key)) {
      s.decision = 'conflict';
      s.selected = null;
      s.observable = 'unknown';
      s.issues = ['conflict'];
    }
  return { suggestions, slots: out, lessons: selected.filter((l) => !conflicts.has(l.slot)) };
}

function factDate(f: Fact) {
  switch (f.kind) {
    case 'day':
    case 'loan':
      return f.day;
    case 'lesson':
    case 'visit':
      return f.start.at.slice(0, 10);
    case 'edge':
      return f.time.at.slice(0, 10);
    default:
      return null;
  }
}
export type Choice = Pick<
  Of<'assignment'>,
  | 'program'
  | 'group'
  | 'subject'
  | 'subgroup'
  | 'days'
  | 'profile'
  | 'format'
  | 'slotKeys'
  | 'variants'
>;

export function applyChoices(s: Snapshot, choices: Choice[]): Snapshot {
  const facts = s.facts.filter(
    (f) => f.kind !== 'slot' && (f.kind !== 'assignment' || f.via === 'source'),
  );
  const selections = new Set<string>();
  for (const choice of choices) {
    const {
      program,
      group,
      subject,
      subgroup,
      format,
      profile,
      variants,
      days: { from, until },
    } = choice;
    if (
      (profile !== undefined && profile !== s.scope.profile) ||
      from >= until ||
      !Number.isFinite(stamp(from)) ||
      !Number.isFinite(stamp(until)) ||
      dateOf(stamp(from)) !== from ||
      dateOf(stamp(until)) !== until ||
      !subject ||
      (!subgroup && (!variants || !choice.slotKeys?.length))
    )
      throw Error('Invalid assignment');
    const data = {
      program,
      group,
      subject,
      subgroup,
      format,
      profile,
      variants,
      days: { from, until },
      slotKeys: choice.slotKeys ? [...new Set(choice.slotKeys)].sort() : undefined,
    };
    const key = JSON.stringify(data);
    if (selections.has(key)) continue;
    selections.add(key);
    facts.push({
      ...data,
      kind: 'assignment',
      key,
      parts: [],
      identity: 'compound',
      issues: [],
      via: 'choice',
    });
  }
  facts.push(...resolveSlots(facts, s.period).slots);
  return { ...s, method: methodVersion, selections: [...selections].sort(), facts };
}
// A date (or a whole unfiltered list) is the smallest replaceable unit.
export function snapshot(
  scope: Scope,
  period: Period,
  incoming: Parsed[],
  old?: Snapshot,
  choices?: Choice[],
): Snapshot {
  const window = windowOf(period);
  if (
    old &&
    (old.scope.profile !== scope.profile ||
      old.scope.program !== scope.program ||
      old.scope.group !== scope.group ||
      old.schema !== schemaVersion ||
      old.period.cutoff > period.cutoff ||
      JSON.stringify(old.period.bounds) !== JSON.stringify(period.bounds) ||
      old.period.mode !== period.mode ||
      old.period.campaign !== period.campaign ||
      old.period.zone !== period.zone ||
      old.period.calendar !== period.calendar ||
      JSON.stringify(old.period.terms) !== JSON.stringify(period.terms))
  )
    throw Error('Incompatible snapshot');
  const parts = new Map<string, Coverage>();
  const winners = new Map<
    string,
    { c: Coverage; day: string | null; rows: Fact[]; good: boolean }
  >();
  const failed = new Set<string>();
  const conflicted = new Map<string, string>();
  const oldParts = new Set(old?.parts.map((p) => p.request.part));
  const stale = new Set(old?.staleParts);
  const prior =
    old?.parts
      .filter((c) => !['error', 'unknown', 'na'].includes(c.status))
      .map((coverage) => ({
        coverage,
        facts: old.facts.filter(
          (f) =>
            f.parts.includes(coverage.request.part) &&
            !['membership', 'slot', 'assignment'].includes(f.kind),
        ),
      })) ?? [];
  const sorted = [...prior, ...incoming].sort(
    (a, b) =>
      a.coverage.received.localeCompare(b.coverage.received) ||
      Number(oldParts.has(b.coverage.request.part)) -
        Number(oldParts.has(a.coverage.request.part)) ||
      a.coverage.request.part.localeCompare(b.coverage.request.part),
  );
  for (const { coverage: c, facts } of sorted) {
    const r = c.request;
    if (
      r.profile !== scope.profile ||
      r.program !== scope.program ||
      c.schema !== schemaVersion ||
      c.parser !== version ||
      r.period.cutoff > period.cutoff ||
      c.issues.some((i) => i.code === 'accountChanged')
    )
      throw Error('Incompatible delivery');
    if (parts.has(r.part)) throw Error('Duplicate part');
    parts.set(r.part, c);
    const domain = JSON.stringify([r.source, r.group, r.view]);
    const accepted = new Set(c.accepted.flatMap(days));
    const requested = r.days
      ? days(r.days).filter(
          (d) =>
            contains(window, d) &&
            (!oldParts.has(r.part) || accepted.has(d) || facts.some((f) => factDate(f) === d)),
        )
      : [null];
    const buckets = new Map<string | null, Fact[]>();
    for (const f of facts) {
      const d = r.days ? (f.kind === 'check' ? f.days.from : factDate(f)) : null;
      const bucket = buckets.get(d) ?? [];
      bucket.push(f);
      buckets.set(d, bucket);
    }
    for (const day of requested) {
      const id = domain + '|' + day,
        previous = winners.get(id);
      const rows = buckets.get(day) ?? [];
      if (conflicted.get(id) === c.received) continue;
      const usable =
        !['error', 'unknown', 'na'].includes(c.status) &&
        (day === null ||
          accepted.has(day) ||
          (rows.length > 0 &&
            c.status === 'partial' &&
            !c.issues.some((i) => i.code === 'groupMismatch')));
      const good =
        usable &&
        (c.status === 'complete' ||
          c.status === 'empty' ||
          (day !== null &&
            c.list === 'complete' &&
            !c.rejected &&
            !rows.some((f) => f.issues.some((i) => i !== 'incompleteDay')) &&
            !c.issues.some((i) => ['conflict', 'unknownGroup', 'groupMismatch'].includes(i.code))));
      if (
        !usable ||
        (previous &&
          !good &&
          (previous.good || (oldParts.has(previous.c.request.part) && !oldParts.has(r.part))))
      ) {
        if (!oldParts.has(r.part)) failed.add(id);
        continue;
      }
      if (
        previous &&
        previous.c.received === c.received &&
        previous.good &&
        good &&
        !oldParts.has(previous.c.request.part) &&
        !oldParts.has(r.part)
      ) {
        const keys = (fs: Fact[]) =>
          fs
            .map((f) =>
              JSON.stringify({
                ...f,
                parts: [],
                ...(f.kind === 'achievement' ? { visibilityProof: null } : {}),
              }),
            )
            .sort();
        if (JSON.stringify(keys(previous.rows)) !== JSON.stringify(keys(rows))) {
          const conflict: Coverage = {
            ...c,
            status: 'unknown',
            accepted: [],
            issues: [
              ...c.issues,
              {
                code: 'conflict',
                level: 'reject',
                row: null,
                fact: null,
                days: day ? { from: day, until: next(day) } : null,
                count: 1,
              },
            ],
          };
          parts.set(r.part, conflict);
          conflicted.set(id, c.received);
          winners.delete(id);
          continue;
        }
      }
      if (good) failed.delete(id);
      winners.set(id, { c, rows, day, good });
    }
  }
  const used = new Map<string, string[]>(),
    unique = new Map<string, Fact>();
  for (const [id, { c, day, rows }] of winners) {
    const part = c.request.part;
    if (failed.has(id)) stale.add(part);
    const dates = used.get(part) ?? [];
    if (day && c.accepted.some((a) => contains(a, day))) dates.push(day);
    used.set(part, dates);
    for (const f of rows) {
      const prev = unique.get(f.key);
      if (!prev) unique.set(f.key, { ...f, parts: [part] });
      else if (!prev.parts.includes(part)) {
        const strip = (x: Fact) =>
          JSON.stringify({
            ...x,
            parts: [],
            ...(x.kind === 'achievement' ? { visibilityProof: null } : {}),
          });
        if (strip(prev) !== strip(f)) prev.issues = [...prev.issues, 'conflict'];
        prev.parts.push(part);
      }
    }
  }
  const facts = [...unique.values()].sort((a, b) => a.key.localeCompare(b.key));
  facts.push(...memberships(facts, period));
  const persisted = of(old?.facts ?? [], 'assignment');
  facts.push(...persisted.filter((a) => a.via === 'source' && !facts.some((f) => f.key === a.key)));
  const kept = [...parts.values()]
    .filter(
      (c) =>
        used.has(c.request.part) ||
        (!oldParts.has(c.request.part) && c.status !== 'complete' && c.status !== 'empty'),
    )
    .map((c) => ({ ...c, accepted: ranges(used.get(c.request.part) ?? []) }));
  return applyChoices(
    {
      scope,
      period,
      schema: schemaVersion,
      method: methodVersion,
      selections: of(facts, 'assignment').map((a) => a.key),
      facts,
      parts: kept,
      staleParts: [...stale].filter((p) => used.has(p)),
    },
    choices ?? persisted.filter((a) => a.via === 'choice'),
  );
}
