import type { Snapshot, Target, Result } from './types.ts';
import { days, ranges, windowOf, contains, DAY, stamp, total, type Span } from './time.ts';
import { enrolled } from './snapshot.ts';

export function sourceCoverage(s: Snapshot, source: Target['source']) {
  const parts = s.parts.filter((p) => p.request.source === source);
  const window = windowOf(s.period);
  const expected = days(window).filter(
    (d) => source === 'loans' || enrolled(s.facts, d, s.scope.program),
  );
  const received = new Set(parts.flatMap((p) => p.accepted.flatMap(days)));
  const covered = expected.filter((d) => received.has(d));
  const timed = ['loans', 'scud', 'attendance', 'schedule'].includes(source);
  return {
    source,
    expected: timed ? expected.length : null,
    returned: timed ? covered.length : null,
    percent: timed && expected.length ? (100 * covered.length) / expected.length : null,
    missing: timed ? ranges(expected.filter((d) => !received.has(d))) : [],
    parts: parts.map((p) => ({
      part: p.request.part,
      status: p.status,
      received: p.received,
      stale: s.staleParts.includes(p.request.part),
      missing: p.missing,
      issues: p.issues,
    })),
  };
}

// Comparing two snapshots is optional. Refuse changes of scope or measurement base.
export function compareMetric(a: Snapshot, b: Snapshot, x: Result, y: Result): Result | null {
  const domain = (s: Snapshot, r: Result) =>
    JSON.stringify([
      s.scope.profile,
      s.scope.group,
      s.scope.program,
      s.schema,
      s.method,
      { ...s.period, cutoff: undefined },
      windowOf(s.period),
      s.selections.slice().sort(),
      r.key,
      r.formula,
      r.unit,
      r.audience,
      s.parts
        .filter((p) => r.parts.includes(p.request.part))
        .map((p) =>
          JSON.stringify([
            p.request.source,
            p.request.group,
            p.request.view,
            p.accepted,
            p.status,
            p.parser,
          ]),
        )
        .sort(),
    ]);
  if (
    x.stale ||
    y.stale ||
    x.status !== 'complete' ||
    y.status !== 'complete' ||
    typeof x.value !== 'number' ||
    typeof y.value !== 'number' ||
    domain(a, x) !== domain(b, y)
  )
    return null;
  return {
    ...y,
    key: 'quality.delta',
    value: y.value - x.value,
    unit: y.unit === '%' ? 'п.п.' : y.unit,
    base: null,
    numerator: null,
    denominator: null,
    bounds: null,
    parts: [...new Set([...x.parts, ...y.parts])],
  };
}

export function spearman(pairs: [number, number][]) {
  if (pairs.length < 10) return null;
  const rank = (axis: 0 | 1) =>
    pairs.map((v) =>
      pairs.reduce(
        (s, p) => s + (p[axis] < v[axis] ? 1 : p[axis] === v[axis] ? 0.5 : 0),
        -pairs.length / 2,
      ),
    );
  const a = rank(0),
    b = rank(1);
  const dot = (x: number[], y: number[]) => x.reduce((s, n, i) => s + n * y[i], 0);
  const scale = Math.sqrt(dot(a, a) * dot(b, b));
  return scale ? dot(a, b) / scale : null;
}

export function loanCounts(s: Snapshot) {
  const loans = s.facts
    .filter((f) => f.kind === 'loan')
    .filter((f) => !f.issues.length && f.identity === 'stable');
  const window = windowOf(s.period);
  const events = loans.filter((l) => contains(window, l.day));
  const issues = events.filter((l) => l.action === 'issue');
  // A current holding can close the right edge only when the snapshot confirms the copy.
  const periods = new Map<string, Span[]>();
  const holdings = new Set(
    s.facts
      .filter((f) => f.kind === 'holding' && !f.issues.length)
      .map((h) => (h.kind === 'holding' ? h.copy : null)),
  );
  let sufficient = loans.length > 0 && loans.every((l) => l.loan && l.copy);
  const end = Math.min(stamp(window.until), stamp(s.period.cutoff.slice(0, 10)));
  for (const id of new Set(loans.map((l) => l.loan))) {
    const records = loans.filter((l) => l.loan === id);
    const starts = records.filter((l) => l.action === 'issue'),
      ends = records.filter((l) => l.action === 'return');
    const copy = starts[0]?.copy;
    if (
      !copy ||
      starts.length !== 1 ||
      ends.length > 1 ||
      records.some((r) => r.copy !== copy) ||
      (!ends.length && !holdings.has(copy))
    ) {
      sufficient = false;
      continue;
    }
    const from = stamp(starts[0].day),
      until = ends.length ? stamp(ends[0].day) : end;
    if (until < from) {
      sufficient = false;
      continue;
    }
    const spans = periods.get(copy) ?? [];
    spans.push([Math.max(from, stamp(window.from)), Math.min(end, until)]);
    periods.set(copy, spans);
  }
  const bookdays = sufficient
    ? [...periods.values()].reduce((n, spans) => n + total(spans) / DAY, 0)
    : null;
  return {
    bookdays,
    loans: issues.length,
    books: issues.every((l) => l.edition) ? new Set(issues.map((l) => l.edition)).size : null,
    returns: events.filter((l) => l.action === 'return').length,
    renewals: events.filter((l) => l.action === 'renew').length,
  };
}
