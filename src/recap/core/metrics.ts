import type { Snapshot, Result, Target, Value, Mark, Of, Fact } from './types.ts';
import {
  days,
  windowOf,
  contains,
  DAY,
  stamp,
  dateOf,
  ranges,
  clip,
  total,
  union,
  type Span,
} from './time.ts';
import { of, enrolled, resolveSlots, methodVersion } from './snapshot.ts';
import { loanCounts, spearman } from './coverage.ts';
import { inspect } from './html.ts';

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const mean = (values: number[]) => (values.length ? sum(values) / values.length : null);
const median = (values: number[]) => {
  const v = [...values].sort((a, b) => a - b),
    mid = Math.floor(v.length / 2);
  return v.length ? (v[mid] + v[Math.floor((v.length - 1) / 2)]) / 2 : null;
};
const max = (v: number[]) => (v.length ? Math.max(...v) : null);
const unique = (v: unknown[]) => new Set(v.filter((x) => x != null)).size;
function group<T>(rows: T[], key: (r: T) => string) {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(row);
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
}
const counts = (xs: string[]) =>
  group(xs, (x) => x).map(([bucket, rows]) => ({ bucket, value: rows.length, base: xs.length }));
function streak(ds: string[]) {
  let current = 0,
    best = 0,
    prev = -Infinity;
  for (const d of [...new Set(ds)].sort()) {
    current = stamp(d) - prev === DAY ? current + 1 : 1;
    best = Math.max(best, current);
    prev = stamp(d);
  }
  return best;
}
function pass(m: Mark) {
  return m.type === 'binary' ? m.pass : m.type === 'five' ? m.value >= 3 : null;
}
const numeric = (ms: Mark[]) => ms.flatMap((m) => (m.type === 'five' ? [m.value] : []));
const dateKey = (a: Of<'achievement'>) =>
  a.date.type === 'day' ? a.date.day : a.date.type === 'event' ? a.date.start : null;
export type Options = {
  campusDay?: (day: string, seconds: number) => void;
  publicAchievements?: string[];
  lateSeconds?: number;
  viewedAt?: string;
  timelineDay?: string;
};
export function calculate(s: Snapshot, options: Options = {}) {
  const results: Record<string, Result> = {};
  const { facts, period: p } = s,
    window = windowOf(p),
    dates = days(window);
  const today = p.cutoff.slice(0, 10);
  const activeDates = dates.filter((d) => enrolled(facts, d, s.scope.program));
  function writer(sources: Target['source'][], limited = false) {
    const parts = s.parts.filter((c) => sources.includes(c.request.source));
    const exclusions = parts.flatMap((c) => c.issues);
    const usable = parts.some((c) => ['complete', 'empty', 'partial'].includes(c.status));
    const partial = limited || parts.some((c) => !['complete', 'empty'].includes(c.status));
    function put(
      key: string,
      value: Value | null,
      unit = 'шт.',
      base: number | null = null,
      numerator: number | null = null,
      denominator: number | null = null,
    ) {
      const absent =
        !usable ||
        value === null ||
        (partial && value === 0 && base === null) ||
        (Array.isArray(value) && value.length === 0 && key !== 'quality.gaps');
      const result: Result = {
        key,
        period: p,
        audience: 'personal',
        value: absent ? null : value,
        unit,
        base,
        numerator,
        denominator,
        bounds: null,
        status: absent
          ? parts.length && parts.every((c) => c.status === 'error')
            ? 'error'
            : 'unknown'
          : partial
            ? 'partial'
            : parts.every((c) => c.status === 'empty')
              ? 'empty'
              : 'complete',
        parts: parts.map((c) => c.request.part),
        stale: parts.some((c) => s.staleParts.includes(c.request.part)),
        exclusions,
        method: methodVersion,
        formula: methodVersion,
      };
      results[key] = result;
      return result;
    }
    function pct(key: string, n: number, d: number, base = d) {
      return put(key, d ? (100 * n) / d : null, '%', base, n, d);
    }
    return { put, pct };
  }

  const study = writer(['study']),
    orders = of(facts, 'order'),
    members = of(facts, 'membership');
  const starts = orders
    .flatMap((o) =>
      o.action === 'admit' && o.effective && o.effective <= today ? [o.effective] : [],
    )
    .sort();
  const events = orders.filter((o) => o.effective && contains(window, o.effective));
  study.put('study.start', starts[0] ?? null, 'дата');
  study.put(
    'study.active',
    starts.length && members.length && members.every((m) => m.certainty === 'confirmed')
      ? activeDates.length
      : null,
    'дни',
  );
  study.put(
    'study.orders',
    orders.some((o) => !o.effective) && !events.length ? null : events.length,
  );
  const historyComplete =
    starts.length > 0 &&
    members.length > 0 &&
    members.every((m) => m.certainty === 'confirmed') &&
    s.parts.some((c) => c.request.source === 'study' && c.status === 'complete');
  if (historyComplete)
    study.put(
      'study.first_year',
      contains(window, starts[0]) && !orders.some((o) => o.effective && o.effective < starts[0]),
      'признак',
    );
  const terms = of(facts, 'term').filter(
    (t) =>
      t.evidence === 'official' &&
      t.days &&
      t.days.from < window.until &&
      t.days.until > window.from,
  );
  if (terms.length)
    study.put(
      'study.semesters',
      unique(terms.map((t) => JSON.stringify([t.program, t.academicStart, t.term]))),
    );
  const moves = events.filter(
    (o) =>
      o.action === 'move' &&
      o.group &&
      members.some(
        (m) =>
          m.program === o.program &&
          m.until === o.effective &&
          m.group &&
          m.group !== o.group &&
          m.certainty === 'confirmed',
      ),
  );
  study.put('study.moves', historyComplete ? moves.length : null);
  study.put(
    'study.groups',
    members.length
      ? unique(
          members
            .filter(
              (m) =>
                m.group &&
                m.certainty === 'confirmed' &&
                m.from &&
                m.from < window.until &&
                (!m.until || m.until > window.from),
            )
            .map((m) => JSON.stringify([m.program, m.group])),
        )
      : null,
  );

  const campusParts = s.parts.filter((c) => c.request.source === 'scud');
  const accepted = new Set(campusParts.flatMap((c) => c.accepted.flatMap(days)));
  const missing = activeDates.filter((d) => !accepted.has(d));
  const scud = writer(
    ['scud'],
    !!missing.length || !members.length || members.some((m) => m.certainty !== 'confirmed'),
  );
  const ds = of(facts, 'day').filter((d) => contains(window, d.day) && enrolled(facts, d.day));
  const lo = stamp(window.from),
    hi = Math.min(stamp(p.cutoff), stamp(window.until));
  const spans = union(
    of(facts, 'visit')
      .filter((v) => stamp(v.end.at) <= stamp(p.cutoff))
      .map((v) => [stamp(v.start.at), stamp(v.end.at)]),
  );
  const full = new Set(ds.filter((d) => d.closed && d.scale === 'usable').map((d) => d.day));
  const active = activeDates
    .map((day) => {
      const a = stamp(day),
        intervals = clip(spans, a, Math.min(a + DAY, hi));
      return { day, intervals, time: total(intervals), dow: new Date(a * 1000).getUTCDay() };
    })
    .filter((d) => d.time > 0);
  const complete = active.filter((d) => full.has(d.day)),
    times = complete.map((d) => d.time).sort((a, b) => a - b);
  const seconds = sum(active.map((d) => d.time));
  if (options.campusDay) for (const d of active) options.campusDay(d.day, d.time);
  const edges = of(facts, 'edge')
    .filter(
      (e) =>
        stamp(e.time.at) >= lo && stamp(e.time.at) < hi && enrolled(facts, e.time.at.slice(0, 10)),
    )
    .sort((a, b) => a.time.at.localeCompare(b.time.at));
  const ins = edges.filter((e) => e.direction === 'in'),
    outs = edges.filter((e) => e.direction === 'out');
  const { put, pct } = scud;
  const diagnostics = writer([...new Set(s.parts.map((c) => c.request.source))]);
  const viewedAt = options.viewedAt ?? p.cutoff;
  const issues = s.parts.flatMap((c) => c.issues);
  diagnostics.put(
    'quality.duplicates',
    issues.filter((i) => i.code === 'duplicate').length,
    'шт.',
    s.parts.length,
  );
  diagnostics.put(
    'quality.conflicts',
    issues.filter((i) => i.code === 'conflict' || i.code === 'scaleConflict').length,
    'шт.',
    s.parts.length,
  );
  diagnostics.put(
    'quality.undated',
    issues.filter((i) => i.code === 'undated').length,
    'шт.',
    s.parts.length,
  );
  diagnostics.put(
    'quality.fresh',
    s.parts
      .filter((c) => c.received <= viewedAt && !['unknown', 'error'].includes(c.status))
      .map((c) => ({
        bucket: c.request.part,
        value: (stamp(viewedAt) - stamp(c.received)) / 3600,
        base: null,
      })),
    'ч',
  );
  if (starts.length && members.length && members.every((m) => m.certainty === 'confirmed')) {
    const tenure = days({ from: starts[0], until: dateOf(stamp(p.cutoff) + DAY - 1) }).filter((d) =>
      enrolled(facts, d, s.scope.program),
    );
    study.put('study.tenure', tenure.length, 'дни');
  }
  const checks = of(facts, 'check').filter(
    (c) =>
      c.scope === 'academicOnly' &&
      c.total &&
      c.days.from === window.from &&
      c.days.until === window.until,
  );
  if (
    checks.length === 1 &&
    !missing.length &&
    ds.every((d) => d.scale === 'usable' || d.scale === 'noMarks')
  )
    put('quality.reconcile', (seconds - checks[0].total!.seconds) / 60, 'мин');
  const milestones = [10, 25, 50, 100, 150, 200].flatMap((k) =>
    active[k - 1] &&
    !ds.some((d) => d.day <= active[k - 1].day && ['partial', 'unknown'].includes(d.scale)) &&
    !missing.some((d) => d <= active[k - 1].day)
      ? [{ bucket: String(k), value: active[k - 1].day, base: null }]
      : [],
  );
  put('study.milestones', milestones, 'дата');
  put('quality.days', activeDates.length, 'дни');
  put('quality.returned', activeDates.length - missing.length, 'дни', activeDates.length);
  pct('quality.coverage', activeDates.length - missing.length, activeDates.length);
  put(
    'quality.gaps',
    ranges(missing).map((g) => g.from + '/' + g.until),
    'интервалы',
  );
  pct(
    'quality.usable',
    ds.filter((d) => d.closed && (d.scale === 'usable' || d.scale === 'noMarks')).length,
    activeDates.filter((d) => d < today).length,
  );
  put(
    'quality.broken',
    ds.flatMap((d) => d.segments).filter((t) => t.issues.length).length,
    'шт.',
    ds.length,
  );
  const dailySpan = complete.flatMap((d) => {
    const first = ins.find((e) => e.time.at.startsWith(d.day)),
      last = outs.findLast((e) => e.time.at.startsWith(d.day));
    if (!first || !last || stamp(last.time.at) <= stamp(first.time.at)) return [];
    return [stamp(last.time.at) - stamp(first.time.at)];
  });
  put(
    'campus.span',
    dailySpan.length
      ? [
          { bucket: 'median', value: median(dailySpan)!, base: dailySpan.length },
          { bucket: 'max', value: max(dailySpan)!, base: dailySpan.length },
        ]
      : null,
    'с',
    dailySpan.length,
  );
  put('campus.time', seconds, 'с');
  put('campus.days', active.length, 'дни');
  put('campus.first', ins[0]?.time.at ?? null, 'дата');
  put('campus.last', ins.at(-1)?.time.at ?? null, 'дата');
  put(
    'campus.visits',
    spans.filter(([a]) => a >= lo && a < hi && enrolled(facts, dateOf(a))).length,
  );
  put(
    'campus.returns',
    sum(complete.map((d) => d.intervals.length - 1)),
    'шт.',
    complete.length || null,
  );
  put(
    'campus.return_days',
    complete.filter((d) => d.intervals.length > 1).length,
    'дни',
    complete.length || null,
  );
  put('campus.mean', mean(times), 'с', times.length);
  put('campus.median', median(times), 'с', times.length);
  put(
    'campus.p90',
    times.length >= 10 ? times[Math.ceil(times.length * 0.9) - 1] : null,
    'с',
    times.length,
  );
  put('campus.longest', max(times), 'с', times.length);
  put('campus.shortest', times[0] ?? null, 'с', times.length);
  put(
    'campus.continuous',
    max(
      spans
        .filter(
          ([a, b]) =>
            a >= lo && b <= hi && enrolled(facts, dateOf(a)) && enrolled(facts, dateOf(b - 1)),
        )
        .map(([a, b]) => b - a),
    ),
    'с',
  );
  put(
    'campus.outside',
    complete.length
      ? sum(complete.map((d) => d.intervals.at(-1)![1] - d.intervals[0][0] - d.time))
      : null,
    'с',
    complete.length,
  );
  const weekend = active.filter((d) => d.dow === 0 || d.dow === 6);
  put('campus.weekend', weekend.length, 'дни', active.length || null);
  pct('campus.weekend_share', sum(weekend.map((d) => d.time)), seconds);
  put('campus.months', unique(active.map((d) => d.day.slice(0, 7))));
  put('campus.streak', streak(active.map((d) => d.day)), 'дни');
  put(
    'campus.threshold',
    [4, 6, 8].map((h) => ({
      bucket: String(h),
      base: times.length,
      value: times.filter((t) => t >= 3600 * h).length,
    })),
    'дни',
  );
  put('campus.equivalent', seconds / DAY, 'сутки');
  for (const [name, fn] of [
    ['weekday', sum],
    ['weekday_mean', mean],
  ] as const) {
    put(
      'campus.' + name,
      group(name === 'weekday' ? active : complete, (d) => String(d.dow)).map(([bucket, rows]) => ({
        bucket,
        value: fn(rows.map((d) => d.time))!,
        base: rows.length,
      })),
      'с',
    );
  }
  const closed = new Set(
    ds.filter((d) => d.closed && (d.scale === 'usable' || d.scale === 'noMarks')).map((d) => d.day),
  );
  const monday = (d: string) =>
    dateOf(stamp(d) - ((new Date(stamp(d) * 1000).getUTCDay() + 6) % 7) * DAY);
  const fullyCovered = (d: string, month: boolean) => {
    const start = month ? d + '-01' : d;
    const end = month
      ? dateOf(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1) / 1000)
      : dateOf(stamp(d) + DAY * 7);
    return days({ from: start, until: end }).every((x) => closed.has(x));
  };
  const weekly = group(active, (d) => monday(d.day)).filter(([d]) => fullyCovered(d, false));
  const monthly = group(active, (d) => d.day.slice(0, 7)).filter(([d]) => fullyCovered(d, true));
  put(
    'campus.month',
    max(monthly.map(([, ds]) => sum(ds.map((d) => d.time)))),
    'с',
    monthly.length,
  );
  put('campus.week', max(weekly.map(([, ds]) => sum(ds.map((d) => d.time)))), 'с', weekly.length);
  let weeklyRun = 0,
    weeklyBest = 0,
    lastWeek = -Infinity;
  for (const [d] of weekly) {
    weeklyRun = stamp(d) - lastWeek === 7 * DAY ? weeklyRun + 1 : 1;
    lastWeek = stamp(d);
    weeklyBest = Math.max(weeklyRun, weeklyBest);
  }
  put('campus.weekly_streak', weekly.length ? weeklyBest : null, 'недели');
  const heat = new Map<string, number>();
  for (const d of active)
    for (const [a, b] of d.intervals) {
      for (let h = Math.floor(a / 3600) * 3600; h < b; h += 3600) {
        const k = d.dow + '/' + ((h / 3600) % 24);
        heat.set(k, (heat.get(k) ?? 0) + Math.min(b, h + 3600) - Math.max(a, h));
      }
    }
  put(
    'rhythm.heat',
    [...heat].map(([bucket, value]) => ({ bucket, value, base: null })),
    'с',
  );
  const clockTimes = (arr: typeof edges, last: boolean) =>
    group(
      arr.filter((e) => full.has(e.time.at.slice(0, 10))),
      (e) => e.time.at.slice(0, 10),
    ).map(([, rows]) => stamp(rows.at(last ? -1 : 0)!.time.at) % DAY);
  const first = clockTimes(ins, false),
    last = clockTimes(outs, true);
  const mid = median(first);
  put('rhythm.early', first.length ? Math.min(...first) : null, 'с');
  put('rhythm.late', max(last), 'с');
  put('rhythm.arrival', mid, 'с', first.length);
  put('rhythm.departure', median(last), 'с', last.length);
  pct('rhythm.before', first.filter((t) => t < 32400).length, first.length);
  pct('rhythm.after', last.filter((t) => t >= 64800).length, last.length);
  pct('rhythm.morning', first.filter((t) => t < 43200).length, first.length);
  pct(
    'rhythm.stable',
    first.filter((t) => mid !== null && Math.abs(t - mid) <= 900).length,
    first.length,
  );
  const sortedFirst = [...first].sort((a, b) => a - b);
  const rank = (q: number) => sortedFirst[Math.ceil(q * first.length) - 1];
  put('rhythm.spread', first.length ? rank(0.75) - rank(0.25) : null, 'с', first.length);
  const peaks = counts(first.map((t) => String(Math.floor(t / 1800) * 1800)));
  put(
    'rhythm.peak',
    peaks.filter((x) => x.value === max(peaks.map((p) => p.value))).map((x) => Number(x.bucket)),
    'с',
    first.length,
  );
  const monthIns = monthly
    .map(([, rows]) =>
      clockTimes(
        ins.filter((i) => rows.some((d) => i.time.at.startsWith(d.day))),
        false,
      ),
    )
    .filter((v) => v.length >= 5);
  put(
    'rhythm.shift',
    monthIns.length >= 2 ? median(monthIns.at(-1)!)! - median(monthIns[0])! : null,
    'с',
  );
  const gates = edges.flatMap((e) => (e.point.gate ? [e.point.gate] : []));
  const buildings = ins.flatMap((e) => (e.point.building ? [e.point.building] : []));
  const gateCounts = counts(gates),
    buildingCounts = counts(buildings);
  put('place.gate', gateCounts);
  pct('place.gate_share', max(gateCounts.map((g) => g.value)) ?? 0, gates.length);
  put(
    'place.main',
    buildingCounts.filter((g) => g.value === max(buildingCounts.map((b) => b.value))),
  );
  const knownBuildings = group(
    edges.filter((e) => e.point.building),
    (e) => e.point.building!,
  );
  put(
    'place.days',
    knownBuildings.map(([bucket, rows]) => ({
      bucket,
      value: unique(rows.map((e) => e.time.at.slice(0, 10))),
      base: null,
    })),
    'дни',
  );
  put(
    'place.new',
    knownBuildings.map(([bucket, rows]) => ({
      bucket,
      value: rows[0].time.at.slice(0, 10),
      base: null,
    })),
    'дата',
  );
  const routes: string[] = [];
  for (const [, rows] of group(edges, (e) => e.time.at.slice(0, 10))) {
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i];
      if (
        a.time.at !== b.time.at &&
        a.point.building &&
        b.point.building &&
        a.point.building !== b.point.building
      )
        routes.push(JSON.stringify([a.point.building, b.point.building]));
    }
  }
  put('place.sequence', routes.length, 'шт.', edges.length || null);
  put('place.route', counts(routes));
  const edgeMap = new Map(edges.map((e) => [e.key, e]));
  const pairs = of(facts, 'visit').flatMap((v) => {
    const [a, b] = v.edges.map((id) => edgeMap.get(id)?.point.building);
    return a && b ? [{ a, b, v }] : [];
  });
  put('place.pair', pairs.filter((x) => x.a !== x.b).length, 'шт.', pairs.length || null);
  put(
    'place.single_same',
    group(
      pairs.filter((x) => x.a === x.b),
      (x) => x.a,
    ).map(([bucket, rows]) => ({
      bucket,
      value: total(rows.map(({ v }) => [stamp(v.start.at), stamp(v.end.at)])),
      base: rows.length,
    })),
    'с',
  );
  put('place.entries', ins.length);
  put('place.exits', outs.length);
  put('place.buildings', unique(edges.map((e) => e.point.building)));
  put('place.gates', unique(edges.map((e) => e.point.gate)));
  const byDay = group(edges, (e) => e.time.at.slice(0, 10)).map(([, rows]) =>
    unique(rows.map((e) => e.point.building)),
  );
  put('place.multi', byDay.filter((n) => n > 1).length, 'дни', byDay.length || null);
  put(
    'place.record',
    max(
      group(
        edges.filter((e) => full.has(e.time.at.slice(0, 10))),
        (e) => e.time.at.slice(0, 10),
      ).map(([, rows]) => unique(rows.map((e) => e.point.building))),
    ),
  );

  const { slots: allSlots, lessons } = resolveSlots(facts, p);
  const slots = allSlots.filter((slot) => slot.decision !== 'excluded');
  const estimated = slots.some((slot) => slot.inferred);
  const knownPlan = new Set(
    s.parts
      .filter((c) => ['attendance', 'schedule'].includes(c.request.source))
      .flatMap((c) => c.accepted.flatMap(days)),
  );
  const planLimited =
    estimated ||
    slots.length !== lessons.length ||
    activeDates.some((d) => !knownPlan.has(d)) ||
    !members.length ||
    members.some((m) => m.certainty !== 'confirmed');
  const plan = writer(['attendance', 'schedule'], planLimited);
  const cancelled = of(facts, 'lesson').filter(
    (l) =>
      l.state === 'cancelled' && contains(window, l.start.at.slice(0, 10)) && l.end.at <= p.cutoff,
  );
  if (cancelled.length) plan.put('plan.cancel', unique(cancelled.map((l) => l.slot)));
  const schedule = group(lessons, (l) => l.start.at.slice(0, 10));
  const intervals = lessons.map((l) => [stamp(l.start.at), stamp(l.end.at)] as Span);
  const duration = total(intervals);
  const unresolved = new Set(slots.filter((slot) => !slot.selected).map((slot) => slot.key));
  const disputed = of(facts, 'lesson').filter((l) => unresolved.has(l.slot));
  const disputedDays = new Set(disputed.map((l) => l.start.at.slice(0, 10)));
  const byDate = new Map(schedule);
  const priorDays = schedule.filter(([d]) => d < today && knownPlan.has(d) && !disputedDays.has(d));
  const gaps = priorDays.flatMap(([, ls]) =>
    ls.slice(1).map((l, i) => stamp(l.start.at) - stamp(ls[i].end.at)),
  );
  const closedDuration = sum(
    priorDays.flatMap(([, ls]) => ls.map((l) => stamp(l.end.at) - stamp(l.start.at))),
  );
  plan.put('plan.classes', lessons.length);
  plan.put('plan.slots', slots.length);
  plan.put('plan.estimated', slots.filter((slot) => slot.inferred).length);
  plan.put('plan.days', schedule.length, 'дни');
  plan.put('plan.duration', duration, 'с');
  plan.put('plan.clock', duration, 'с');
  plan.put('plan.average', mean(schedule.map(([, ls]) => ls.length)), 'пар/день', schedule.length);
  const busy = priorDays
    .map(([day, ls]) => ({
      day,
      n: ls.length,
      time: sum(ls.map((l) => stamp(l.end.at) - stamp(l.start.at))),
    }))
    .sort((a, b) => b.n - a.n || b.time - a.time);
  plan.put(
    'plan.max',
    busy.filter((d) => d.n === busy[0].n && d.time === busy[0].time).map((d) => d.day),
    'дата',
    busy[0]?.n ?? null,
  );
  plan.put(
    'plan.one',
    priorDays.length ? priorDays.filter(([, ls]) => ls.length === 1).length : null,
    'дни',
    priorDays.length || null,
  );
  plan.put('plan.gaps', priorDays.length ? sum(gaps) : null, 'с', priorDays.length || null);
  plan.put(
    'plan.windows',
    priorDays.length ? gaps.filter((g) => g >= 3600).length : null,
    'шт.',
    priorDays.length || null,
  );
  plan.put('plan.gap_record', max(gaps), 'с');
  plan.pct('plan.density', closedDuration, closedDuration + sum(gaps));
  plan.put('plan.streak', streak(schedule.map(([d]) => d)), 'дни');
  plan.put(
    'plan.first',
    schedule.filter(([, ls]) => ls.some((l) => l.pair === 1)).length,
    'дни',
    schedule.length || null,
  );
  plan.put('plan.last', counts(priorDays.map(([, ls]) => String(ls.at(-1)!.pair ?? 'unknown'))));
  plan.put('plan.start', median(priorDays.map(([, ls]) => stamp(ls[0].start.at) % DAY)), 'с');
  plan.put(
    'plan.end',
    median(priorDays.map(([d, ls]) => stamp(ls.at(-1)!.end.at) - stamp(d))),
    'с',
  );
  const dow = (d: string) => new Date(stamp(d) * 1000).getUTCDay();
  plan.put(
    'plan.weekend',
    schedule.filter(([d]) => [0, 6].includes(dow(d))).length,
    'дни',
    schedule.length || null,
  );
  const load = (ls: typeof lessons) => sum(ls.map((x) => stamp(x.end.at) - stamp(x.start.at)));
  plan.put('plan.longest', max(schedule.map(([, ls]) => load(ls))), 'с');
  for (const [key, fn] of [
    ['plan.types', (l: Of<'lesson'>) => l.format],
    ['plan.weekday', (l: Of<'lesson'>) => String(dow(l.start.at.slice(0, 10)))],
    ['plan.week', (l: Of<'lesson'>) => monday(l.start.at.slice(0, 10))],
    ['subject.load', (l: Of<'lesson'>) => l.subject],
  ] as const) {
    plan.put(
      key,
      group(lessons, fn)
        .filter(([bucket]) => !!bucket)
        .map(([bucket, ls]) => ({ bucket, value: load(ls), base: ls.length })),
      'с',
    );
  }
  const sport = lessons.filter((l) =>
    /физическ.*культур|физкультур|общефизическая подготовка|спортивные игры/i.test(l.subject),
  );
  plan.put('subject.sport', sport.length, 'шт.', lessons.length || null);
  const venue = (l: Of<'lesson'>) =>
    l.room && l.modality !== 'online' ? JSON.stringify([l.building, l.room]) : null;
  plan.put('subject.venues', unique(sport.map(venue)));
  plan.put('subject.teacher_first', counts(priorDays.flatMap(([, ls]) => ls[0].teachers)));
  const teacherPairs = lessons.flatMap((l) => l.teachers.map((t) => ({ t, l })));
  plan.put(
    'subject.teacher_range',
    group(teacherPairs, (x) => x.t).map(([bucket, rows]) => ({
      bucket,
      value: unique(rows.map((x) => x.l.subject)),
      base: rows.length,
    })),
  );
  plan.put('subject.count', unique(lessons.map((l) => l.subject).filter(Boolean)));
  plan.put('subject.teachers', unique(lessons.flatMap((l) => l.teachers)));
  plan.put('subject.rooms', unique(lessons.map(venue)));
  plan.put(
    'subject.variety',
    max(schedule.map(([, ls]) => unique(ls.map((l) => l.subject).filter(Boolean)))),
  );
  plan.put(
    'subject.teacher_load',
    group(teacherPairs, (p) => p.t).map(([bucket, rows]) => ({
      bucket,
      value: load(rows.map((r) => r.l)),
      base: rows.length,
    })),
    'с',
  );
  const observed = lessons.flatMap((l) => {
    if (!l.segments || l.gates !== 'yes' || l.modality !== 'onsite') return [];
    const a = stamp(l.start.at),
      b = stamp(l.end.at),
      check = inspect(l.segments, a, b);
    if (check.issues.length) return [];
    const spans = check.spans('target'),
      t = total(spans),
      d = b - a;
    const head = t ? spans[0][0] - a : 0,
      tail = t ? b - spans.at(-1)![1] : 0;
    return [
      { l, t, d, head, tail, inner: d - t - head - tail, other: total(check.spans('other')) },
    ];
  });
  const obs = writer(['attendance', 'schedule'], planLimited || observed.length !== slots.length);
  const n = observed.length,
    any = observed.filter((x) => x.t > 0),
    all = any.filter((x) => x.t === x.d);
  const expected = sum(observed.map((x) => x.d)),
    time = sum(observed.map((x) => x.t));
  plan.pct('quality.eligible', n, lessons.length);
  plan.pct('quality.minute_coverage', expected, duration);
  plan.put('presence.known', n, 'шт.', lessons.length || null);
  plan.put('presence.unknown', lessons.length - n, 'шт.', lessons.length || null);
  for (const [k, v] of Object.entries({
    any: any.length,
    none: n - any.length,
    all: all.length,
    partial: any.length - all.length,
    time,
    expected,
    outside: expected - time,
    other: sum(observed.map((x) => x.other)),
    other_only: observed.filter((x) => !x.t && x.other).length,
  })) {
    obs.put(
      'presence.' + k,
      n ? v : null,
      ['time', 'expected', 'outside', 'other'].includes(k) ? 'с' : 'шт.',
      n,
    );
  }
  obs.pct('presence.any_rate', any.length, n);
  obs.pct('presence.all_rate', all.length, n);
  obs.pct('presence.threshold', observed.filter((x) => 4 * x.t >= 3 * x.d).length, n);
  obs.pct('presence.ratio', time, expected, n);
  obs.pct('presence.mean', sum(observed.map((x) => x.t / x.d)), n);
  const bounds = obs.put(
    'presence.bounds',
    duration ? [(100 * time) / duration, (100 * (time + duration - expected)) / duration] : null,
    '%',
    lessons.length,
  );
  if (duration)
    bounds.bounds = {
      low: (100 * time) / duration,
      high: (100 * (time + duration - expected)) / duration,
    };
  const bins = [0, 0, 0, 0, 0, 0];
  for (const { t, d } of observed) bins[t === 0 ? 0 : t === d ? 5 : 1 + Math.floor((t * 4) / d)]++;
  obs.put(
    'presence.bins',
    bins.map((value, i) => ({
      bucket: ['0', '(0,25)', '[25,50)', '[50,75)', '[75,100)', '100'][i],
      value,
      base: n,
    })),
  );
  const subjects = group(observed, (x) => x.l.subject);
  const rated = subjects.filter(
    ([name, rows]) =>
      rows.length >= 3 && rows.length >= 0.8 * lessons.filter((l) => l.subject === name).length,
  );
  if (
    p.mode === 'term' &&
    p.terms.length === 1 &&
    p.calendar === 'official' &&
    slots.length === lessons.length
  ) {
    const pairs = rated.flatMap(([name, rows]): [number, number][] => {
      const marks = of(facts, 'control').filter(
        (f) =>
          f.term === p.terms[0] &&
          f.subject === name &&
          f.current !== 'no' &&
          f.group === rows[0].l.group &&
          (!f.posted || f.posted <= today),
      );
      const grades = numeric(marks.map((m) => m.final));
      return grades.length === 1 && marks.length === 1
        ? [[grades[0], sum(rows.map((r) => r.t)) / sum(rows.map((r) => r.d))]]
        : [];
    });
    writer(['attendance', 'progress'], planLimited).put(
      'module.link',
      spearman(pairs),
      'ρ',
      pairs.length,
    );
  }
  obs.put(
    'subject.time',
    subjects.map(([bucket, rows]) => ({
      bucket,
      value: sum(rows.map((r) => r.t)),
      base: rows.length,
    })),
    'с',
  );
  obs.put(
    'subject.ratio',
    rated.map(([bucket, rows]) => ({
      bucket,
      value: (100 * sum(rows.map((r) => r.t))) / sum(rows.map((r) => r.d)),
      base: rows.length,
    })),
    '%',
  );
  const teacherTime = observed.flatMap((x) => x.l.teachers.map((t) => ({ t, time: x.t })));
  obs.put(
    'subject.teacher_seen',
    group(teacherTime, (x) => x.t).map(([bucket, rows]) => ({
      bucket,
      value: sum(rows.map((r) => r.time)),
      base: rows.length,
    })),
    'с',
  );
  const sportObs = observed.filter((x) => sport.includes(x.l));
  obs.pct(
    'subject.sport_time',
    sum(sportObs.map((x) => x.t)),
    sum(sportObs.map((x) => x.d)),
    sportObs.length,
  );
  const hits = new Set(any.map((x) => x.l.key));
  const fullDays = new Set(
    schedule
      .filter(([d, ls]) => !disputedDays.has(d) && ls.every((l) => hits.has(l.key)))
      .map(([d]) => d),
  );
  const series = (flags: boolean[]) => {
    let best = 0,
      current = 0;
    for (const flag of flags) {
      current = flag ? current + 1 : 0;
      best = Math.max(best, current);
    }
    return best;
  };
  if (lessons.length) {
    obs.put(
      'presence.run',
      series(
        activeDates.flatMap((d) =>
          !knownPlan.has(d) || disputedDays.has(d)
            ? [false]
            : (byDate.get(d) ?? []).map((l) => hits.has(l.key)),
        ),
      ),
      'шт.',
      lessons.length || null,
    );
    obs.put(
      'presence.run_days',
      series(
        activeDates.flatMap((d) =>
          !knownPlan.has(d) || disputedDays.has(d)
            ? [false]
            : byDate.has(d)
              ? [fullDays.has(d)]
              : [],
        ),
      ),
      'дни',
      schedule.length || null,
    );
  }
  // A parallel class in another course cannot invalidate an otherwise complete subject.
  const disputedSubjects = new Set(disputed.map((l) => l.subject));
  const completeSubjects = subjects.filter(
    ([name, rows]) =>
      !disputedSubjects.has(name) &&
      rows.length >= 3 &&
      lessons.filter((l) => l.subject === name).length === rows.length,
  );
  if (completeSubjects.length) {
    obs.put(
      'subject.perfect',
      completeSubjects.filter(([, rows]) => rows.every((r) => r.t === r.d)).length,
      'шт.',
      completeSubjects.length,
    );
    obs.put(
      'subject.all_seen',
      completeSubjects.filter(([, rows]) => rows.every((r) => r.t > 0)).length,
      'шт.',
      completeSubjects.length,
    );
  }
  obs.put('presence.full_days', fullDays.size, 'дни', schedule.length || null);
  for (const [key, fn] of [
    ['month', (x: (typeof observed)[number]) => x.l.start.at.slice(0, 7)],
    ['by_pair', (x: (typeof observed)[number]) => String(x.l.pair)],
  ] as const)
    obs.put(
      'presence.' + key,
      group(observed, fn).map(([bucket, rows]) => ({
        bucket,
        value: (100 * sum(rows.map((x) => x.t))) / sum(rows.map((x) => x.d)),
        base: rows.length,
      })),
      '%',
    );
  const threshold = options.lateSeconds ?? 300;
  const late = any.filter((x) => x.head > threshold);
  obs.put('timing.base', any.length, 'шт.', n || null);
  for (const [k, v] of Object.entries({
    late: late.length,
    early: any.filter((x) => x.tail > threshold).length,
    both: late.filter((x) => x.tail > threshold).length,
  }))
    obs.put('timing.' + k, any.length ? v : null, 'шт.', any.length, v, any.length);
  obs.pct('timing.on_time', any.filter((x) => !x.head).length, any.length);
  for (const [k, axis] of [
    ['start', 'head'],
    ['end', 'tail'],
    ['inside', 'inner'],
  ] as const) {
    const data = any.map((x) => x[axis]);
    obs.put('timing.' + axis, any.length ? data : null, 'с', any.length);
    obs.put('timing.lost_' + k, any.length ? sum(data) : null, 'с', any.length);
  }
  obs.put('timing.typical', median(late.map((x) => x.head)), 'с', late.length);
  const jointly = writer(['scud', 'attendance', 'schedule'], missing.length > 0 || planLimited);

  const studyDays = new Set(schedule.map(([d]) => d)),
    activeSet = new Set(active.map((d) => d.day));
  if (studyDays.size && ds.length)
    jointly.put(
      'campus.study_streak',
      series(
        activeDates.flatMap((d) =>
          !knownPlan.has(d) || disputedDays.has(d) || !accepted.has(d)
            ? [false]
            : studyDays.has(d)
              ? [activeSet.has(d)]
              : [],
        ),
      ),
      'дни',
    );
  const switches = priorDays.flatMap(([, ls]) =>
    ls
      .slice(1)
      .flatMap((l, i) =>
        l.building && ls[i].building && l.building !== ls[i].building
          ? [stamp(l.start.at) - stamp(ls[i].end.at)]
          : [],
      ),
  );
  const adjacent = priorDays.flatMap(([, ls]) =>
    ls.slice(1).filter((l, i) => l.building && ls[i].building),
  );
  if (adjacent.length) {
    plan.put('day.switch', switches.length, 'шт.', adjacent.length);
    plan.put(
      'day.tight',
      switches.filter((t) => t >= 0 && t <= 900).length,
      'шт.',
      adjacent.length,
    );
  }
  const lead = priorDays.flatMap(([day, ls]) => {
    const l = ls[0],
      start = stamp(l.start.at);
    if (disputedDays.has(day) || !observed.some((x) => x.l === l && x.t > 0) || !l.segments)
      return [];
    const continuous = union(
      l.segments.flatMap((t) =>
        t.meaning === 'target' && !t.issues.length && t.start && t.end
          ? [[stamp(t.start.at), stamp(t.end.at)] as Span]
          : [],
      ),
    );
    const covering = continuous.find(([a, b]) => a < start && b > start);
    return covering && !inspect(l.segments, covering[0], start).issues.length
      ? [start - covering[0]]
      : [];
  });
  obs.put('day.lead', lead.length ? lead : null, 'с', lead.length);
  const selectedDay = options.timelineDay;
  if (
    selectedDay &&
    full.has(selectedDay) &&
    knownPlan.has(selectedDay) &&
    !disputedDays.has(selectedDay)
  ) {
    const markers = [
      ...edges
        .filter((e) => e.time.at.startsWith(selectedDay))
        .map((e) => ({ at: e.time.at, type: 'scud.' + e.direction })),
      ...lessons
        .filter((l) => l.start.at.startsWith(selectedDay))
        .flatMap((l) => [
          { at: l.start.at, type: 'plan.start' },
          { at: l.end.at, type: 'plan.end' },
        ]),
    ];
    jointly.put(
      'day.timeline',
      group(markers, (m) => m.at).map(([bucket, rows]) => ({
        bucket,
        value: rows
          .map((r) => r.type)
          .sort()
          .join('+'),
        base: null,
      })),
      'события',
    );
  }
  const split = { before: 0, during: 0, between: 0, after: 0, free: 0, windows: 0 };
  let joint = 0,
    windows = 0,
    single = 0;
  for (const d of complete) {
    if (!knownPlan.has(d.day) || disputedDays.has(d.day)) continue;
    joint += d.time;
    const dayPlan = clip(intervals, stamp(d.day), stamp(d.day) + DAY);
    if (!dayPlan.length) {
      split.free += d.time;
      continue;
    }
    if (byDate.get(d.day)?.length === 1) single++;
    split.before += total(clip(d.intervals, stamp(d.day), dayPlan[0][0]));
    split.after += total(clip(d.intervals, dayPlan.at(-1)![1], stamp(d.day) + DAY));
    dayPlan.forEach(([a, b], i) => {
      split.during += total(clip(d.intervals, a, b));
      if (i) {
        const start = dayPlan[i - 1][1],
          gap = total(clip(d.intervals, start, a));
        split.between += gap;
        if (a - start >= 3600) {
          split.windows += gap;
          windows += a - start;
        }
      }
    });
  }
  for (const [k, v] of Object.entries(split)) jointly.put('day.' + k, joint ? v : null, 'с', joint);
  jointly.put('day.extra', joint ? joint - split.during : null, 'с', joint);
  jointly.pct('day.share', joint - split.during, joint);
  jointly.pct('day.window_share', split.windows, windows);
  jointly.put(
    'day.single',
    joint ? single : null,
    'дни',
    joint ? complete.filter((d) => knownPlan.has(d.day) && !disputedDays.has(d.day)).length : null,
  );
  academic(facts, s, writer);
  services(facts, s, writer, options);
  const story = (key: string, flag: boolean, eligible = true) =>
    put('story.' + key, eligible ? flag : null, 'признак');
  story(
    'early',
    first.filter((t) => t < 32400).length * 10 >= 7 * first.length,
    first.length >= 10,
  );
  story('evening', last.filter((t) => t >= 64800).length * 2 >= last.length, last.length >= 10);
  story('regular', Number(results['rhythm.stable'].value) >= 60, first.length >= 15);
  story('explorer', knownBuildings.length >= 5 && byDay.filter((n) => n > 1).length >= 3);
  story(
    'home',
    buildingCounts.some((b) => b.value * 5 >= buildings.length * 4),
    buildings.length >= 10 && buildings.length * 10 >= ins.length * 9,
  );
  story(
    'marathon',
    times.some((t) => t >= 8 * 3600),
  );
  story('milestone', milestones.length > 0);
  writer(['progress']).put(
    'story.growth',
    Number(results['module.best']?.value) >= 1 || null,
    'признак',
  );
  writer(['attendance', 'schedule', 'portfolio']).put(
    'story.sport',
    sport.length >= 3 || Number(results['portfolio.sport'].value) > 0
      ? true
      : !planLimited && results['portfolio.sport'].status === 'complete'
        ? false
        : null,
    'признак',
  );
  const signature = [
    'research',
    'many',
    'sport',
    'growth',
    'marathon',
    'milestone',
    'explorer',
    'regular',
    'early',
    'evening',
    'home',
  ].find((k) => {
    const r = results['story.' + k];
    return r?.value === true && r.status === 'complete' && !r.stale;
  });
  if (signature)
    results['story.signature'] = {
      ...results['story.' + signature],
      key: 'story.signature',
      unit: 'ключ',
      value: signature,
    };
  return results;
}
type Writer = (
  sources: Target['source'][],
  limited?: boolean,
) => {
  put: (key: string, value: Value | null, unit?: string, base?: number | null) => Result;
  pct: (key: string, n: number, d: number) => Result;
};

function academic(facts: Fact[], s: Snapshot, writer: Writer) {
  const p = s.period,
    w = windowOf(p),
    calendar = p.mode === 'calendar';
  const term = (t: string | null) => !!t && (p.terms.includes(t) || p.mode === 'study');
  const controls = of(facts, 'control').filter(
    (f) => !f.posted || f.posted <= p.cutoff.slice(0, 10),
  );
  const groups = group(controls, (c) =>
    JSON.stringify([c.program, c.term, c.subject, c.control, c.point]),
  );
  const effective = groups.flatMap(([, rows]) => {
    const current = rows.filter((c) => c.current === 'yes');
    return current.length === 1
      ? current
      : rows.length === 1 && rows[0].current !== 'no'
        ? rows
        : [];
  });
  const selected = effective.filter((c) =>
    calendar ? c.posted && contains(w, c.posted) : term(c.term),
  );
  const known = selected.filter((c) => pass(c.final) !== null);
  const passed = known.filter((c) => pass(c.final));
  const scores = numeric(known.map((c) => c.final));
  const { put, pct } = writer(
    ['progress'],
    effective.length !== groups.length || (!calendar && !p.terms.length && p.mode !== 'study'),
  );
  const required = selected.filter((c) => c.required === 'yes');
  const complete =
    !calendar &&
    required.length > 0 &&
    effective.length === groups.length &&
    selected.every((c) => c.required !== 'unknown') &&
    s.parts.filter((c) => c.request.source === 'progress').every((c) => c.status === 'complete');
  put('grade.controls', calendar ? selected.length : complete ? required.length : null);
  put('grade.posted', known.length);
  put('grade.passed', passed.length, 'шт.', known.length || null);
  put('grade.failed', known.length - passed.length, 'шт.', known.length || null);
  pct('grade.success', passed.length, known.length);
  if (complete) {
    put('grade.pending', required.filter((c) => c.final.type === 'blank').length);
    pct('grade.ready', required.filter((c) => pass(c.final) !== null).length, required.length);
    put(
      'grade.closed',
      group(required, (c) => c.subject).filter(([, cs]) => cs.every((c) => pass(c.final))).length,
    );
    put(
      'grade.all_high',
      scores.length
        ? required.every((c) => pass(c.final)) &&
            scores.every((x) => x >= 4) &&
            passed.length === known.length
        : null,
      'признак',
    );
  }
  put('grade.mean', mean(scores), 'баллы', scores.length);
  put('grade.median', median(scores), 'баллы', scores.length);
  pct('grade.excellent', scores.filter((n) => n === 5).length, scores.length);
  put('grade.exams', counts(passed.map((c) => c.control)));
  put(
    'grade.distribution',
    counts(
      selected.map(({ final: m }) =>
        m.type === 'five'
          ? String(m.value)
          : m.type === 'binary'
            ? m.pass
              ? 'pass'
              : 'fail'
            : m.type,
      ),
    ),
  );
  const dated = known.flatMap((c) => (c.posted && contains(w, c.posted) ? [c.posted] : []));
  put('grade.dates', unique(dated), 'дни');
  let run = 0,
    best = 0;
  for (const [, rows] of group(
    selected.filter((c) => c.posted && contains(w, c.posted)),
    (c) => c.posted!,
  )) {
    run = rows.every((c) => pass(c.final)) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  put('grade.streak', dated.length ? best : null, 'дни');
  put(
    'grade.burst',
    max(dated.map((d) => dated.filter((x) => x >= d && stamp(x) - stamp(d) < 7 * DAY).length)),
  );
  const summaries = of(facts, 'summary').filter((c) => term(c.term));
  const official =
    summaries.length > 1 && s.scope.group
      ? summaries.filter((c) => c.group === s.scope.group)
      : summaries;
  put('grade.official', official.length === 1 ? official[0].final : null, 'баллы');
  if (p.terms.length === 2) {
    const byTerm = p.terms.map((t) =>
      selected.filter((c) => c.term === t && c.final.type === 'five'),
    );
    const common = byTerm[0]
      .filter((c) => byTerm[1].some((other) => other.control === c.control))
      .map((c) => c.control);
    const nums = byTerm.map((rows) =>
      numeric(rows.filter((c) => common.includes(c.control)).map((c) => c.final)),
    );
    if (nums.every((x) => x.length))
      put(
        'grade.trend',
        [
          { bucket: 'delta', value: mean(nums[1])! - mean(nums[0])!, base: null },
          ...nums.map((v, i) => ({ bucket: p.terms[i], value: mean(v)!, base: v.length })),
        ],
        'баллы',
      );
  }
  // A first attempt in December and a second in January give one January retake.
  const attempts = groups
    .map(([, cs]) => cs.filter((c) => c.attempt && pass(c.final) !== null))
    .filter((cs) => cs.length > 1);
  if (attempts.length) {
    let count = 0,
      ambiguous = false;
    for (const rows of attempts) {
      const ids = new Map<string, Set<string>>();
      for (const c of rows) {
        const dates = ids.get(c.attempt!) ?? new Set<string>();
        if (c.posted) dates.add(c.posted);
        ids.set(c.attempt!, dates);
      }
      if (!calendar) {
        if (term(rows[0].term)) count += ids.size - 1;
        continue;
      }
      if ([...ids.values()].some((d) => d.size !== 1)) {
        ambiguous = true;
        continue;
      }
      count += [...ids.values()]
        .map((d) => [...d][0])
        .sort()
        .slice(1)
        .filter((d) => contains(w, d)).length;
    }
    put('grade.retake', ambiguous ? null : count);
  }
  const modules = effective.filter((c) => term(c.term));
  if (modules.length && unique(modules.map((c) => c.term)) === 1) {
    for (const k of ['observed', 'passed', 'mean', 'skips'] as const) {
      const buckets = [0, 1].flatMap((i) => {
        const ms = modules.map((c) => c.modules[i]);
        const grades = ms.map((m) => m.mark).filter((m) => pass(m) !== null);
        const skips = ms.flatMap((m) => (m.skips === null ? [] : [m.skips]));
        const value =
          k === 'mean'
            ? mean(numeric(grades))
            : k === 'skips'
              ? skips.length
                ? sum(skips)
                : null
              : k === 'passed'
                ? grades.filter(pass).length
                : grades.length;
        return value === null
          ? []
          : [
              {
                bucket: 'M' + (i + 1),
                value,
                base:
                  k === 'skips'
                    ? skips.length
                    : k === 'mean'
                      ? numeric(grades).length
                      : grades.length,
              },
            ];
      });
      put(
        'module.' + k,
        buckets.length ? buckets : null,
        k === 'mean' ? 'баллы' : k === 'skips' ? 'ед. ЛК' : 'шт.',
      );
    }
    const diffs = modules.flatMap((c) => {
      const [a, b] = c.modules.map((m) => m.mark);
      return a.type === 'five' && b.type === 'five' ? [b.value - a.value] : [];
    });
    put('module.paired', diffs.length);
    put('module.growth', mean(diffs), 'баллы', diffs.length);
    put('module.directions', counts(diffs.map((x) => (x > 0 ? 'up' : x < 0 ? 'down' : 'same'))));
    put('module.best', max(diffs.filter((x) => x > 0)), 'баллы');
    put(
      'module.zero_skips',
      group(modules, (c) => c.subject).filter(([, cs]) =>
        cs.every((c) => c.modules.every((m) => m.skips === 0)),
      ).length,
    );
    const finals = modules.flatMap((c) => {
      const [a, b] = c.modules.map((m) => m.mark);
      return a.type === 'five' && b.type === 'five' && c.final.type === 'five'
        ? [c.final.value - (a.value + b.value) / 2]
        : [];
    });
    put('module.final', mean(finals), 'баллы', finals.length);
    put(
      'module.recovery',
      modules.filter((c) => {
        const [a, b] = c.modules.map((m) => m.mark);
        return a.type === 'binary' && !a.pass && b.type === 'binary' && b.pass;
      }).length,
    );
  }
  const educ = writer(['educ']),
    courses = of(facts, 'course').filter((c) => term(c.term)),
    links = of(facts, 'link').filter((l) => courses.some((c) => c.key === l.course));
  if (courses.length) {
    const subjectByCourse = new Map(
      courses.map((c) => [c.key, JSON.stringify([c.plan, c.subject])]),
    );
    const subjects = group(links, (l) => subjectByCourse.get(l.course)!);
    educ.put('educ.subjects', unique([...subjectByCourse.values()]));
    educ.put('educ.breadth', max(subjects.map(([, ls]) => unique(ls.map((l) => l.competency)))));
    if (courses.some((c) => c.syllabi.length))
      educ.put(
        'educ.programs',
        unique(courses.filter((c) => c.syllabi.length).map((c) => subjectByCourse.get(c.key))),
      );

    educ.put('educ.competencies', unique(links.map((l) => l.competency)));
    educ.put(
      'educ.edges',
      unique(links.map((l) => JSON.stringify([subjectByCourse.get(l.course), l.competency]))),
    );
    educ.put('educ.stages', unique(links.map((l) => l.stage)));
    const linked = (c: Of<'course'>, g: Of<'control'>) =>
      g.program === c.program &&
      g.group === c.group &&
      g.term === c.term &&
      g.subject === c.subject;
    const earned = courses.filter((c) => {
      const needed = required.filter((g) => linked(c, g));
      return needed.length && needed.every((g) => pass(g.final));
    });
    writer(['educ', 'progress']).put(
      'educ.credits',
      complete && earned.length && earned.every((c) => c.credits !== null)
        ? sum(earned.map((c) => c.credits!))
        : null,
      'з.е.',
      earned.length,
    );
    const positive = courses.filter((c) =>
      passed.some(
        (g) =>
          g.program === c.program &&
          g.term === c.term &&
          g.subject === c.subject &&
          g.group === c.group,
      ),
    );
    writer(['educ', 'progress']).put(
      'educ.touched',
      positive.length
        ? unique(
            links.filter((l) => positive.some((c) => c.key === l.course)).map((l) => l.competency),
          )
        : null,
    );
  }
}

function services(facts: Fact[], s: Snapshot, writer: Writer, options: Options) {
  const p = s.period,
    w = windowOf(p);
  const statements = of(facts, 'statement').filter((f) => f.filed && contains(w, f.filed));
  const requests = writer(['statements']);
  requests.put('services.requests', statements.length);
  requests.put(
    'services.types',
    counts(statements.flatMap((x) => (x.category ? [x.category] : []))),
  );
  requests.put(
    'services.statuses',
    counts(statements.flatMap((x) => (x.status ? [x.status] : []))),
  );
  requests.put('services.months', counts(statements.map((x) => x.filed!.slice(0, 7))));
  const known = statements.filter(
    (f) =>
      f.status &&
      /^(исполнен[оа]?|выполнен[оа]?|executed|apply|processing|withdraw|reject|отозван[оа]?|отклонен[оа]?|подан[оа]?|в обработке)$/.test(
        f.status,
      ),
  );
  const done = known.filter((f) => /^(исполнен[оа]?|выполнен[оа]?|executed)$/.test(f.status!));
  requests.pct('services.done', done.length, known.length);
  const waits = done.flatMap((f) =>
    f.executed && f.filed && f.executed >= f.filed && f.executed <= p.cutoff.slice(0, 10)
      ? [(stamp(f.executed) - stamp(f.filed)) / DAY]
      : [],
  );
  if (waits.length) requests.put('services.speed', median(waits), 'дни', waits.length);
  const loans = writer(['loans']);
  if (
    of(facts, 'loan').length &&
    of(facts, 'loan').every((l) => l.identity === 'stable' && !l.issues.length)
  )
    for (const [k, v] of Object.entries(loanCounts(s))) {
      if (k === 'bookdays') writer(['loans', 'holdings']).put('services.bookdays', v, 'книго-дни');
      else loans.put('services.' + k, v);
    }
  const holdings = of(facts, 'holding');
  if (
    holdings.length ||
    s.parts.some((c) => c.request.source === 'holdings' && c.status === 'empty')
  )
    writer(['holdings']).put('services.in_hand', unique(holdings.map((h) => h.copy)));
  const aggregate = of(facts, 'sentAggregate').filter(
    (f) =>
      f.days.from === w.from &&
      f.days.until === w.until &&
      f.cutoff === p.cutoff &&
      Number.isSafeInteger(f.count) &&
      f.count >= 0,
  );
  if (aggregate.length === 1) writer(['dialogs']).put('services.sent', aggregate[0].count);
  const dialogs = of(facts, 'dialogs')[0],
    messages = writer(['dialogs']);
  messages.put('services.dialogs', dialogs?.teacherCount ?? null);
  messages.put('services.unread', dialogs?.unread ?? null);
  const { put } = writer(['portfolio']);
  const records = of(facts, 'achievement').filter((a) => {
    const d = a.date;
    if (d.type === 'year')
      return (
        a.category === 'paper' &&
        p.mode === 'calendar' &&
        p.bounds.from === d.year + '-01-01' &&
        p.bounds.until === d.year + 1 + '-01-01' &&
        p.cutoff >= p.bounds.from
      );
    if (d.type === 'uncertain') return d.possible.from >= w.from && d.possible.until <= w.until;
    const day = dateKey(a);
    return (
      day &&
      contains(w, day) &&
      (day < p.cutoff.slice(0, 10) || a.completed === 'yes') &&
      (p.mode !== 'study' || enrolled(facts, day))
    );
  });
  const accepted = records.filter((a) => a.approval === 'accepted' && a.archived !== 'yes');
  const visible = accepted.filter(
    (a) =>
      a.visibility === 'public' && a.visibilityProof && options.publicAchievements?.includes(a.key),
  );
  put('portfolio.items', accepted.length);
  put('portfolio.public', visible.length);
  put('portfolio.status', counts(records.map((a) => a.approval)));
  const fields = accepted.flatMap((a) => [...new Set(a.fields)]);
  put('portfolio.fields', unique(fields));
  put('portfolio.main', counts(fields));
  const exact = accepted.flatMap((a) => (dateKey(a) ? [dateKey(a)!] : [])).sort();
  put('portfolio.calendar', unique(exact.map((d) => d.slice(0, 7))));
  put('portfolio.first', exact[0] ?? null, 'дата');
  put('portfolio.peak', max(counts(exact.map((d) => d.slice(0, 7))).map((v) => v.value)));
  const papers = accepted.filter((a) => a.category === 'paper');
  const participations = accepted.filter((a) => a.category === 'participation');
  const talks = accepted.filter((a) => a.category === 'talk');
  put('portfolio.talks', talks.length);
  put('portfolio.conferences', unique(talks.map((a) => a.conference)));
  put('portfolio.papers', papers.length);
  put('portfolio.journals', unique(papers.map((a) => a.journal)));
  put(
    'portfolio.pages',
    papers.length && papers.every((a) => a.pages !== null)
      ? sum(papers.map((a) => a.pages!))
      : null,
    'стр.',
  );
  put('portfolio.events', unique(participations.map((a) => a.event)));
  put('portfolio.participations', participations.length);
  const events = group(
    participations.filter((a) => a.event),
    (a) => a.event!,
  );
  put(
    'portfolio.levels',
    counts(
      events.map(([, rows]) =>
        unique(rows.map((a) => a.level)) === 1 ? rows.find((a) => a.level)!.level! : 'unknown',
      ),
    ),
  );
  put(
    'portfolio.awards',
    participations.filter(
      (a) => a.award && /^(победитель|призёр|призер|лауреат|[123] место)$/.test(a.award),
    ).length,
    'шт.',
    participations.length || null,
  );
  put('portfolio.projects', unique(accepted.map((a) => a.project)));
  put('portfolio.organizers', unique(participations.map((a) => a.organizer)));
  writer(
    ['portfolio'],
    accepted.some((a) => !a.city),
  ).put('portfolio.geo', accepted.some((a) => a.city) ? unique(accepted.map((a) => a.city)) : null);
  if (papers.every((a) => a.coauthored !== 'unknown') && papers.length)
    put('portfolio.coauthored', papers.filter((a) => a.coauthored === 'yes').length);
  for (const category of ['sport', 'ip', 'thanks'])
    put('portfolio.' + category, accepted.filter((a) => a.category === category).length);
  put(
    'story.research',
    accepted.some((a) => ['talk', 'paper', 'ip'].includes(a.category)) || null,
    'признак',
  );
  put(
    'story.many',
    unique(fields) >= 3 ? true : accepted.every((a) => a.fields.length) ? false : null,
    'признак',
  );
  const works = of(facts, 'work').filter((f) => f.term && p.terms.includes(f.term));
  if (p.terms.length) {
    put('portfolio.works', works.length);
    put('portfolio.work_subjects', unique(works.map((a) => a.subject)));
  }
}

// A card cannot carry internal part keys, diagnostics or unselected achievements.
export function publicCard(s: Snapshot, selected: string[], keys: string[]) {
  const allowed = new Set([
    'campus.time',
    'campus.days',
    'place.buildings',
    'subject.count',
    'portfolio.public',
    'portfolio.papers',
    'portfolio.talks',
    'portfolio.ip',
    'portfolio.sport',
    'story.research',
    'story.many',
  ]);
  const stalePortfolio = s.parts.some(
    (c) => c.request.source === 'portfolio' && s.staleParts.includes(c.request.part),
  );
  const facts = s.facts.filter(
    (f) =>
      f.kind !== 'achievement' ||
      (!stalePortfolio &&
        f.visibility === 'public' &&
        !!f.visibilityProof &&
        selected.includes(f.key)),
  );
  const results = calculate({ ...s, facts }, { publicAchievements: selected });
  return [...new Set(keys)]
    .filter((k) => allowed.has(k))
    .flatMap((key) => {
      const { value, unit, method, status, stale } = results[key];
      return value === null || value === false || value === 0
        ? []
        : [{ key, value, unit, method, status, stale }];
    });
}
