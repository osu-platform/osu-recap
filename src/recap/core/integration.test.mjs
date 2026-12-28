import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignmentReview,
  applyChoices,
  calculate,
  compareMetric,
  days,
  resolveSlots,
} from './index.ts';
import { stamp, iso } from './time.ts';
const scope = { profile: 'fixture', program: 'p', group: 'g' };
const period = {
  bounds: { from: '2026-03-01', until: '2026-03-16' },
  mode: 'term',
  campaign: 'fixture',
  terms: ['2'],
  zone: 'Asia/Yekaterinburg',
  calendar: 'official',
  cutoff: '2026-03-16T00:00:00',
};
const dates = days(period.bounds);
const clock = (at) => ({ at, precision: 'second' });
function fixture(sources) {
  const parts = sources.map((source) => ({
    request: { ...scope, source, part: source, days: period.bounds, period },
    status: 'complete',
    accepted: [period.bounds],
    issues: [],
    received: period.cutoff,
    parser: '2',
  }));
  const facts = [];
  function add(source, data) {
    const fact = {
      parts: [source],
      key: 'k' + facts.length,
      identity: 'stable',
      issues: [],
      ...data,
    };
    facts.push(fact);
    return fact;
  }
  function lesson(day, index, subject, subgroup = null, ratio = 1) {
    const start = stamp(day) + 8 * 3600 + index * 4500,
      end = start + 3600;
    const segments = [];
    for (const [meaning, a, b] of [
      ['target', start, start + ratio * 3600],
      ['none', start + ratio * 3600, end],
    ]) {
      if (a < b) segments.push({ meaning, start: clock(iso(a)), end: clock(iso(b)), issues: [] });
    }
    return add('attendance', {
      kind: 'lesson',
      slot: day + '/' + index,
      subject,
      group: 'g',
      program: 'p',
      format: 'пз',
      room: 'R',
      building: 'A',
      teachers: ['T'],
      start: clock(iso(start)),
      end: clock(iso(end)),
      state: 'planned',
      origin: 'attendance',
      subgroup,
      common: subgroup ? 'no' : 'yes',
      modality: 'onsite',
      gates: 'yes',
      segments,
    });
  }
  function control(subject, value, extra = {}) {
    const five = (value) => ({ type: 'five', value });
    return add('progress', {
      kind: 'control',
      subject,
      program: 'p',
      group: 'g',
      control: 'exam',
      term: '2',
      required: 'yes',
      current: 'yes',
      final: value ? five(value) : { type: 'blank' },
      posted: value ? dates[0] : null,
      modules: [
        { mark: five(3), skips: 0 },
        { mark: five(5), skips: 0 },
      ],
      ...extra,
    });
  }
  return {
    s: { scope, period, facts, parts, staleParts: [], selections: [], method: '3', schema: '1' },
    add,
    lesson,
    control,
  };
}
function verify(m, expected) {
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(m[key]?.value, value, key);
}
test('535 slots, 753 rows. Recover unlabelled classes and shared times without a prompt', () => {
  const { s, lesson } = fixture(['attendance']);
  // Same slot multiplicities as the audit, with artificial labels and times.
  const slots = [
    ...Array(190).fill(0),
    ...Array(224).fill(1),
    ...Array(38).fill(2),
    ...Array(16).fill(3),
    ...Array(33).fill(4),
    ...Array(34).fill(5),
  ];
  const n = [1, 1, 1, 2, 3, 5];
  s.period = { ...period, bounds: { from: '2026-01-01', until: '2026-03-16' } };
  const d = days(s.period.bounds);
  for (const [i, t] of slots.entries()) {
    for (let j = 0; j < n[t]; j++) {
      const l = lesson(
        d[Math.floor(i / 8)],
        i % 8,
        t === 5 && j === 4 ? 'B' : 'A' + t,
        t < 2 ? null : String(j + 1),
        j ? 1 : 0,
      );
      if (t === 1) l.common = 'unknown';
      if (i < 5) l.gates = 'no';
    }
  }
  assert.equal(s.facts.length, 753);
  const review = assignmentReview(s);
  assert.deepEqual(
    [review.total, review.resolved, review.observable, review.unresolved, review.estimated],
    [535, 535, 530, 0, 345],
  );
  assert.equal(review.suggestions.length, 3);
  assert.equal(review.suggestions.filter((q) => q.reason === 'attendance').length, 1);
  const all = review.suggestions.map((q) => q.options[0]);
  const blank = all[0];
  const chosen = applyChoices(s, all);
  assert.equal(assignmentReview(chosen).unresolved, 0);
  assert.equal(assignmentReview(applyChoices(chosen, [])).unresolved, 0);
  assert.deepEqual(applyChoices(chosen, all), chosen);
  const reopened = JSON.parse(JSON.stringify(chosen));
  const reapplied = applyChoices(reopened, assignmentReview(reopened).choices);
  assert.equal(assignmentReview(reapplied).resolved, 535);
  assert.ok(JSON.stringify(reapplied) === JSON.stringify(chosen));
  assert.throws(() =>
    applyChoices(s, [{ ...blank, days: { from: '2026-02-30', until: '2026-03-02' } }]),
  );
  assert.throws(() => applyChoices({ ...s, scope: { ...scope, profile: 'other' } }, all));
});
test('new alternatives invalidate an old answer, conflicting choices are not picked', () => {
  const { s, lesson } = fixture(['attendance']);
  lesson(dates[0], 0, 'X', '1');
  const opt = assignmentReview(s).questions[0].options[0];
  assert.equal(assignmentReview(applyChoices(s, [opt])).resolved, 1);
  lesson(dates[0], 0, 'X', '2');
  const q = assignmentReview(applyChoices(s, [opt])).suggestions[0];
  assert.equal(q.selected, -1);
  assert.equal(assignmentReview(applyChoices(s, q.options)).reasons.conflict, 1);
});
test('coverage, history, campus, threshold stories, day partition and timeline', () => {
  const { s, lesson, add } = fixture(['study', 'scud', 'attendance']);
  add('study', { kind: 'order', program: 'p', action: 'admit', effective: dates[0], group: 'a' });
  add('study', { kind: 'order', program: 'p', action: 'move', effective: dates[1], group: 'g' });
  for (const [i, group] of ['a', 'g'].entries())
    add('study', {
      kind: 'membership',
      program: 'p',
      group,
      active: 'yes',
      certainty: 'confirmed',
      from: dates[i],
      until: i ? null : dates[1],
    });
  add('study', {
    kind: 'term',
    program: 'p',
    academicStart: 2025,
    term: '2',
    days: period.bounds,
    evidence: 'official',
  });
  for (const day of dates) {
    const start = clock(day + 'T08:00:00'),
      end = clock(day + 'T18:00:00');
    add('scud', { kind: 'day', day, closed: true, scale: 'usable', segments: [] });
    const edges = [start, end].map(
      (time, i) =>
        add('scud', {
          kind: 'edge',
          time,
          direction: i ? 'out' : 'in',
          point: { building: 'A', gate: '1' },
        }).key,
    );
    add('scud', { kind: 'visit', start, end, edges });
  }
  add('scud', {
    kind: 'check',
    scope: 'academicOnly',
    days: period.bounds,
    total: { seconds: 15 * 36000 - 60 },
  });
  const sport = 'Физическая культура';
  lesson(dates[1], 0, sport);
  lesson(dates[2], 0, sport);
  lesson(dates[2], 1, sport).building = 'B';
  lesson(dates[2], 3, 'X').building = 'B';
  lesson(dates[2], 4, 'Y').state = 'cancelled';
  lesson(dates[3], 0, 'Q', '1');
  const m = calculate(s, { timelineDay: dates[1] });
  verify(m, {
    'quality.gaps': [],
    'quality.reconcile': 1,
    'study.start': dates[0],
    'study.tenure': 15,
    'study.active': 15,
    'study.groups': 2,
    'study.moves': 1,
    'study.orders': 2,
    'study.semesters': 1,
    'study.first_year': true,
    'plan.cancel': 1,
    'day.window_share': 100,
    'day.single': 1,
    'day.switch': 1,
    'day.tight': 1,
    'subject.perfect': 1,
    'subject.all_seen': 1,
    'subject.venues': 2,
    'subject.sport_time': 100,
    'story.early': true,
    'story.evening': true,
    'story.regular': true,
    'story.home': true,
    'story.sport': true,
  });
  assert.equal(m['day.timeline'].value[0].value, 'plan.start+scud.in');
  assert.equal(m['day.timeline'].value.length, 3);
  assert.equal(m['day.during'].value, 14400);
  assert.equal(m['day.extra'].value + m['day.during'].value, 14 * 36000);
  const delta = compareMetric(s, s, m['campus.time'], m['campus.time']);
  assert.equal(delta.key, 'quality.delta');
  assert.equal(delta.value, 0);
});
test('a disputed middle lesson cannot create a long break', () => {
  const { s, lesson } = fixture(['attendance']);
  lesson(dates[0], 0, 'A');
  lesson(dates[0], 1, 'B', '1');
  lesson(dates[0], 2, 'C');
  assert.equal(calculate(s)['plan.windows'].value, null);
  const [q] = assignmentReview(s).questions;
  const m = calculate(applyChoices(s, q.options));
  assert.equal(m['plan.windows'].value, 0);
  assert.equal(m['plan.gaps'].value, 1800);
});
test('semester readiness, credits, matched stage, trend and cross-year retake', () => {
  const { s, control, add } = fixture(['progress', 'educ']);
  control('A', 5, { attempt: 'later' });
  control('A', 2, { attempt: 'first', current: 'no', posted: '2025-12-29' });
  control('B', null);
  control('C', 4, { term: '1' });
  add('progress', { kind: 'summary', term: '2', final: 4.7 });
  const course = add('educ', {
    kind: 'course',
    term: '2',
    program: 'p',
    group: 'g',
    plan: 'v',
    subject: 'A',
    credits: 3,
    syllabi: [],
  });
  add('educ', { kind: 'link', course: course.key, competency: 'k' });
  add('educ', { ...course, key: 'other', subject: 'B', credits: 6 });
  const m = calculate(s);
  verify(m, {
    'grade.pending': 1,
    'grade.ready': 50,
    'grade.closed': 1,
    'grade.official': 4.7,
    'grade.all_high': false,
    'grade.retake': 1,
    'module.final': 1,
    'educ.touched': 1,
    'educ.credits': 3,
  });
  const academic = calculate({
    ...s,
    period: { ...s.period, mode: 'academic', terms: ['1', '2'] },
  });
  assert.equal(academic['grade.trend'].value[0].value, 1);
  const yearly = calculate({ ...s, period: { ...s.period, mode: 'calendar' } });
  assert.equal(yearly['grade.retake'].value, 1);
  assert.equal(yearly['grade.ready'], undefined);
});
test('module correlation has ten matched subjects, three observations per subject and tied ranks', () => {
  const { s, lesson, control } = fixture(['attendance', 'progress']);
  for (let i = 0; i < 10; i++) {
    const grade = 2 + (i % 4);
    control('s' + i, grade);
    for (let j = 0; j < 3; j++) lesson(dates[i], j, 's' + i, null, grade / 5);
  }
  assert.equal(calculate(s)['module.link'].value, 1);
  s.facts.pop();
  assert.equal(calculate(s)['module.link'].value, null);
});
test('portfolio, completion dates and explicit service facts never derive book usage from links', () => {
  const { s, add } = fixture(['portfolio', 'loans', 'holdings', 'statements', 'dialogs']);
  add('portfolio', {
    kind: 'achievement',
    category: 'paper',
    approval: 'accepted',
    visibility: 'private',
    coauthored: 'yes',
    city: 'c',
    fields: ['a', 'b', 'c'],
    date: { type: 'day', day: dates[0] },
  });
  add('statements', { kind: 'statement', filed: dates[0], executed: dates[2], status: 'executed' });
  add('dialogs', { kind: 'dialogs', teacherCount: 2, unread: 4, more: 'no' });
  add('dialogs', { kind: 'sentAggregate', count: 5, days: period.bounds, cutoff: period.cutoff });
  for (const [i, action] of ['issue', 'renew', 'return'].entries())
    add('loans', { kind: 'loan', day: dates[i], action, loan: '1', copy: 'a', edition: 'ed' });
  add('holdings', { kind: 'holding', copy: 'b', edition: 'other' });
  verify(calculate(s), {
    'portfolio.geo': 1,
    'portfolio.coauthored': 1,
    'story.many': true,
    'services.speed': 2,
    'services.dialogs': 2,
    'services.unread': 4,
    'services.sent': 5,
    'services.loans': 1,
    'services.returns': 1,
    'services.books': 1,
    'services.renewals': 1,
    'services.bookdays': 2,
    'services.in_hand': 1,
  });
  assert.equal(
    Object.keys(calculate(s)).some((k) => k.startsWith('cohort.')),
    false,
  );
});

test('attendance beats a contradictory teacher, manual correction and reset move the whole series', () => {
  const { s, lesson, control } = fixture(['attendance', 'progress']);
  for (const day of dates.slice(0, 4)) {
    lesson(day, 0, 'X', '1', 0.9).teachers = ['A'];
    lesson(day, 1, 'X', '2', 0).teachers = ['B'];
  }
  control('X', 5, { teachers: ['B'] });
  const r = assignmentReview(s);
  assert.deepEqual([r.resolved, r.excluded, r.suggestions[0].reason], [4, 4, 'attendance']);
  const corrected = applyChoices(s, [r.suggestions[0].options[1]]);
  for (const [data, expected] of [
    [s, '1'],
    [corrected, '2'],
    [applyChoices(corrected, []), '1'],
  ]) {
    const rows = resolveSlots(data.facts, data.period).lessons;
    assert.equal(rows.length, 4);
    assert.ok(rows.every((l) => l.subgroup === expected));
  }
});
test('tied sports keep usable intervals. Undated current teacher only breaks the remaining tie', () => {
  const { s, lesson, control } = fixture(['attendance', 'progress']);
  s.period = { ...period, mode: 'year', terms: [] };
  for (const day of dates.slice(0, 5)) {
    for (let n = 1; n <= 5; n++)
      lesson(day, 0, n < 4 ? 'PE' : 'Sport', String(n), n < 4 ? 0 : 1).teachers = ['T' + n];
  }
  const tied = assignmentReview(s);
  assert.deepEqual(
    [tied.observable, tied.suggestions[0].important, tied.suggestions[0].selected],
    [5, false, -1],
  );
  control('PE', null, { teachers: ['T1'] });
  control('Sport', null, { teachers: ['T5'] });
  const q = assignmentReview(s).suggestions[0];
  assert.equal(q.options[q.selected].subgroup, '5');
  assert.equal(q.reason, 'teacher');
  s.period = { ...s.period, cutoff: '2026-12-01T00:00:00' };
  assert.equal(assignmentReview(s).suggestions[0].selected, -1);
});

test('unobservable parallel schedules retain one provisional series without inventing absences', () => {
  const { s, lesson } = fixture(['attendance']);
  for (const day of dates.slice(0, 5)) {
    lesson(day, 0, 'X', '1').gates = 'no';
    lesson(day, 1, 'X', '2').gates = 'no';
  }
  const r = assignmentReview(s);
  assert.deepEqual([r.resolved, r.excluded, r.observable], [5, 5, 0]);
  assert.equal(r.suggestions[0].important, true);
  assert.equal(r.suggestions[0].reason, 'unknown');
  assert.equal(calculate(s)['plan.classes'].value, 5);
});

test('one discipline can change subgroup between semesters', () => {
  const { s, lesson } = fixture(['attendance']);
  s.period = { ...period, mode: 'year', terms: [], cutoff: '2026-12-01T00:00:00',
    bounds: { from: '2026-01-01', until: '2026-12-01' } };
  for (const day of dates.slice(0, 3)) {
    for (const n of ['1', '2']) {
      lesson(day, 0, 'X', n, Number(n === '1'));
      lesson(day.replace('-03-', '-09-'), 0, 'X', n, Number(n === '2'));
    }
  }
  const { lessons } = resolveSlots(s.facts, s.period);
  assert.equal(lessons.length, 6);
  for (const l of lessons) assert.equal(l.subgroup, l.start.at.includes('-03-0') ? '1' : '2');
});
