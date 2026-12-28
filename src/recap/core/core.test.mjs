import test from 'node:test';
import assert from 'node:assert/strict';
import { spearman } from './coverage.ts';
import {
  calculate,
  mark,
  parse,
  snapshot,
  quarters,
  publicCard,
  resolveSlots,
  sourceCoverage,
  compareMetric,
} from './index.ts';
import { date, days, union, total } from './time.ts';
test('grey boundary is part of the scale, not a physical edge', () => {
  const first =
    seg('gr', ' - 09:00:00 (X: 1)') +
    visit('09:00:00', '11:00:00') +
    seg('gr', '11:00:00 (Y: 1) до 24:00:00');
  const r = deliver(
    'scud',
    form('visits_passdate', '11.03.2026', '12.03.2026') +
      legend +
      graph(first) +
      graph(seg('gr', 'Нет проходов'), '12.03.2026'),
    { from: day.from, until: '2026-03-13' },
  );
  assert.equal(r.coverage.status, 'complete');
  const s = snap(r),
    m = calculate(s);
  assert.equal(m['campus.time'].value, 7200);
  assert.equal(m['campus.span'].value[0].value, 7200);
  assert.equal(m['quality.usable'].numerator, 2);
  assert.equal(s.facts.filter((f) => f.kind === 'edge').length, 2);
  assert.equal(sourceCoverage(s, 'scud').returned, 2);
  assert.equal(sourceCoverage(s, 'attendance').returned, 0);
  assert.equal(scud(seg('gr', 'Нет проходов')).coverage.status, 'unknown');
  assert.equal(
    scud(seg('g', ' - 09:00:00 (X: 1)')).facts.some((f) => f.kind === 'visit'),
    false,
  );
});
test('legend in adjacent cells, duration by teacher, sports ratio and lead', () => {
  const graph = seg('g', '07:30 - 08:45') + seg('gr', '08:45 - 09:30');
  const r = deliver(
    'attendance',
    form('attendance_date') +
      '<table class="attendance_legend"><tr><td><i class="p-g"></i></td><td>Присутствие в учебном корпусе, где проводится занятие</td></tr><tr><td><i class="p-gr"></i></td><td>Отсутствие в зданиях</td></tr></table><table class="attendance_table" data-group="b">' +
      lesson(1, '08:00-09:30', graph).replace('>A<', '>Физическая культура<') +
      '</table>',
    day,
  );
  const m = calculate(snap(r));
  assert.equal(m['subject.teacher_seen'].value[0].value, 2700);
  assert.equal(m['subject.sport_time'].value, 50);
  assert.deepEqual(m['day.lead'].value, [1800]);
  assert.equal(m['subject.ratio'].value, null);
  assert.deepEqual(m['plan.max'].value, [day.from]);
});
test('packed current portfolio reads row status independently of conference status', () => {
  const block = (visibility, version = 'last_version') =>
    '<tr class="version ' +
    visibility +
    ' ' +
    version +
    '"><td class="status_td"><div class="status_icon accepted"></div></td><td class="align_left"><b>Статус конференции:</b> Международная<br><b>Наименование конференции:</b> Событие<br><b>Название доклада:</b> Пример<br><b>Авторы:</b> Автор XYZ<br><b>Место и время проведения:</b> Город, с 01.03.2026 по 02.03.2026</td><td>Файл XYZ</td><td></td></tr>';
  const r = deliver(
    'portfolio',
    '<table class="conference"><tr><th>Статус проверки</th><th>Реквизиты</th><th>Файлы</th></tr>' +
      block('public') +
      block('private', 'previous') +
      '<tr class="conf_separator"><td colspan="4"></td></tr></table>',
  );
  assert.equal(r.facts.length, 1);
  assert.equal(r.facts[0].approval, 'accepted');
  assert.equal(r.facts[0].date.type, 'event');
  assert.equal(r.facts[0].visibility, 'public');
  assert.doesNotMatch(JSON.stringify(r), /xyz|автор|файл/i);
  const conflict = deliver(
    'portfolio',
    '<table class="conference">' + block('private') + block('public') + '</table>',
  );
  assert.equal(conflict.facts[0].issues.includes('conflict'), true);
  assert.deepEqual(
    publicCard(
      snap(conflict),
      conflict.facts.map((f) => f.key),
      ['portfolio.talks'],
    ),
    [],
  );
});
test('unassessed and not studied do not become failures', () => {
  assert.equal(mark('н/а', 'не аттестован').type, 'unassessed');
  assert.equal(mark('н/и', 'не изучал').type, 'na');
  assert.equal(mark('н/а', 'зачтено').type, 'conflict');
});
test('matrix without a plan version remains provisional and independent of calendar', () => {
  const r = deliver(
    'educ',
    '<table class="educproc_tab"><tr><td>calendar</td></tr></table><div class="competence">' +
      table(
        'matrix',
        ['Компетенция', 'Перечень дисциплин', 'Семестр', 'Тип контроля', 'Результат', 'Этап'],
        [
          ['K1', 'A', 3, 'Экзамен', '—', '1'],
          ['K2', 'A', 3, 'Экзамен', '—', '1'],
        ],
      ) +
      '</div>',
  );
  assert.equal(r.coverage.status, 'partial');
  assert.equal(r.facts.filter((f) => f.kind === 'course').length, 1);
  assert.equal(
    r.coverage.issues.some((i) => i.code === 'duplicate'),
    false,
  );
  assert.equal(calculate(snap(r))['educ.breadth'].value, 2);
});
test('status rate excludes unknowns, deltas reject mixed profiles', () => {
  const s = snap(
    deliver(
      'statements',
      table(
        'list_statements',
        ['Номер', 'Дата подачи', 'Статус'],
        [
          ['x', '11.03.2026', 'Выполнено'],
          ['y', '11.03.2026', '—'],
        ],
      ),
    ),
  );
  const x = calculate(s)['services.done'];
  assert.equal(x.denominator, 1);
  assert.equal(x.value, 100);
  assert.equal(compareMetric(s, s, x, x).unit, 'п.п.');
  assert.equal(compareMetric(s, { ...s, scope: { ...scope, profile: 'unrelated' } }, x, x), null);
});
test('rank correlation uses ties and excludes constant or small samples', () => {
  const pairs = Array.from({ length: 10 }, (_, i) => [Math.floor(i / 2), -Math.floor(i / 2)]);
  assert.equal(spearman(pairs), -1);
  assert.equal(spearman(pairs.slice(1)), null);
  assert.equal(spearman(pairs.map(([x]) => [x, 1])), null);
});
test('explicit library events, aggregate and stale export are isolated', () => {
  const portfolio = deliver(
    'portfolio',
    '<h3>Публикации</h3>' +
      table(
        'papers',
        ['Название', 'Год', 'Статус', 'На сайт'],
        [['A', '2026', 'Утверждено', 'Да']],
      ),
  );
  const previous = snap(portfolio);
  const s = snapshot(
    scope,
    period,
    [deliver('portfolio', '', null, { ok: false, reason: 'network' })],
    previous,
  );
  const selected = previous.facts.map((f) => f.key);
  assert.equal(publicCard(previous, selected, ['portfolio.papers']).length, 1);
  assert.deepEqual(publicCard(s, selected, ['portfolio.papers']), []);
  const input = snap();
  const part = (source) => ({
    ...portfolio.coverage,
    request: { ...portfolio.coverage.request, part: source, source },
  });
  input.parts = [part('loans'), part('dialogs')];
  const event = (action, d, id) => ({
    kind: 'loan',
    action,
    loan: 'loanA',
    copy: 'copyA',
    edition: 'bookA',
    identity: 'stable',
    key: id,
    parts: ['loans'],
    issues: [],
    day: d,
  });
  input.facts = [
    event('issue', '2026-02-01', 'a'),
    event('renew', '2026-02-06', 'b'),
    event('return', '2026-02-11', 'c'),
  ];
  const m = calculate(input);
  assert.equal(m['services.bookdays'].value, 10);
  assert.equal(m['services.renewals'].value, 1);
  assert.equal(m['services.books'].value, 1);
  assert.equal(m['services.sent'], undefined);
  input.facts.push({
    kind: 'sentAggregate',
    count: 3,
    days: { from: '2026-01-01', until: '2026-12-27' },
    cutoff: period.cutoff,
    parts: ['dialogs'],
    issues: [],
    key: 'count',
    identity: 'stable',
  });
  assert.equal(calculate(input)['services.sent'].value, 3);
});
test('unmatched semesters and campaigns cannot replace previous snapshots', () => {
  const s = snap(scud(good));
  assert.throws(() => snapshot(scope, { ...period, terms: ['1'] }, [], s));
  assert.throws(() => snapshot(scope, { ...period, campaign: 'another' }, [], s));
});
const scope = { profile: 'student', group: 'b', program: 'p' };
const period = {
  bounds: { from: '2026-01-01', until: '2027-01-01' },
  zone: 'Asia/Yekaterinburg',
  cutoff: '2026-12-26T12:00:00',
  mode: 'calendar',
  terms: ['3'],
  campaign: '2026',
  calendar: 'official',
};
const day = { from: '2026-03-11', until: '2026-03-12' };
const form = (name, a = '11.03.2026', b = a) =>
  '<input name="' +
  name +
  '_from" value="' +
  a +
  '"><input name="' +
  name +
  '_to" value="' +
  b +
  '">';
let seq = 0;
function deliver(source, text, range = null, overrides = {}) {
  const request = {
    ...scope,
    source,
    days: range,
    period,
    run: 'run',
    part: String(++seq),
    view: null,
    page: null,
  };
  return parse({ ok: true, http: 200, request, text, received: period.cutoff, ...overrides });
}
const snap = (...xs) => snapshot(scope, period, xs);
const cells = (vs) => vs.map((x) => '<td>' + x + '</td>').join('');
const row = (vs) => '<tr>' + cells(vs) + '</tr>';
const table = (name, head, rows) =>
  '<table class="' +
  name +
  '"><tr>' +
  head.map((x) => '<th>' + x + '</th>').join('') +
  '</tr>' +
  rows.map(row).join('') +
  '</table>';
const legend =
  '<div class="legend"><i class="p-g">В учебном корпусе занятия</i><i class="p-gr">Нет отметки</i><i class="p-r">В другом корпусе</i><i class="p-lb2">В общежитии</i><i class="p-or">Нарушен порядок в учебном корпусе</i></div>';
const seg = (k, t) => '<div class="p-' + k + '" title="' + t + '"></div>';
const visit = (a, b, k = 'g') => seg(k, a + ' (X: 1) - ' + b + ' (Y: 1)');
const graph = (pieces, d = '11.03.2026') =>
  '<div class="day_graph"><span class="date_visit">' +
  d +
  '</span><div class="peaces-container">' +
  pieces +
  '</div></div>';
const scud = (pieces) => deliver('scud', form('visits_passdate') + legend + graph(pieces), day);
const good = seg('gr', '00:00 - 09:00') + visit('09:00', '11:00') + seg('gr', '11:00 - 24:00');
const attendance = (rows) =>
  deliver(
    'attendance',
    form('attendance_date') +
      legend +
      '<table class="attendance_table" data-group="b">' +
      rows +
      '</table>',
    day,
  );
const tail = (sub, scale, gates = 'да', time = '—') => [sub, 'R', gates, 'teacher', scale, time];
const lesson = (i, t, g, gates = 'да') =>
  row(['11.03.2026', i, t, 'A', 'общая', 'R', gates, 'T', g, '—']);
test('local dates, quarters and overlapping windows', () => {
  assert.equal(date('29.02.2026'), null);
  assert.equal(date('29.02.2024'), '2024-02-29');
  assert.equal(quarters(period).flatMap(days).length, 360);
  assert.equal(quarters(period).length, 4);
  assert.equal(quarters({ ...period, cutoff: '2026-04-01T00:00:00' }).length, 1);
  const a = days({ from: '2026-01-01', until: '2026-07-01' }),
    b = days({ from: '2026-06-23', until: '2026-12-27' });
  assert.deepEqual([a.length, b.length, new Set([...a, ...b]).size], [181, 187, 360]);
  assert.deepEqual(
    union([
      [3, 4],
      [1, 3],
      [2, 4],
      [5, 6],
    ]),
    [
      [1, 4],
      [5, 6],
    ],
  );
  assert.equal(
    total([
      [3, 4],
      [1, 3],
      [2, 4],
      [5, 6],
    ]),
    4,
  );
});
test('trimmed response, absent dates, archive, wrong page and login', () => {
  const r = deliver(
    'scud',
    form('visits_passdate', '11.03.2026', '12.03.2026') + legend + graph(good),
    { from: '2026-03-10', until: '2026-03-13' },
  );
  assert.deepEqual(r.remaining, [
    { from: '2026-03-10', until: day.from },
    { from: day.until, until: '2026-03-13' },
  ]);
  assert.equal(scud(seg('gr', '00:00 - 24:00')).coverage.status, 'unknown');
  assert.equal(deliver('progress', 'Страница не найдена').coverage.status, 'error');
  assert.equal(
    deliver('progress', '<input name=login><input name=psw>').coverage.issues[0].code,
    'auth',
  );
  assert.equal(
    deliver('dialogs', '<script>window.lk_messenger.dialogs=run()</script>').coverage.status,
    'error',
  );
});
test('housing, overlaps, duplicate edges, broken evening', () => {
  const x = scud(
    visit('00:00', '08:00', 'lb2') +
      visit('09:00', '11:00').repeat(2) +
      visit('10:00', '12:00') +
      seg('or', '18:00 до 24:00'),
  );
  const m = calculate(snap(x));
  assert.equal(m['campus.time'].value, 10800);
  assert.equal(m['place.entries'].value, 2);
  assert.equal(m['place.gates'].value, 2);
  assert.equal(m['campus.longest'].value, null);
  assert.equal(
    m['rhythm.heat'].value.reduce((a, b) => a + b.value, 0),
    10800,
  );
});
test('10/7/6/9, colspan, choice and no turnstiles', () => {
  const g = seg('g', '08:00 - 09:00') + seg('g', '08:40 - 09:30') + seg('gr', '09:30 - 10:00');
  const r = attendance(
    '<tr>' +
      ['11.03.2026', 1, '08:30-10:00']
        .map((x, i) => '<td rowspan="' + (i ? 3 : 4) + '">' + x + '</td>')
        .join('') +
      cells(['A', ...tail('1', g)]) +
      '</tr><tr><td rowspan="2">B</td>' +
      cells(tail('2', g)) +
      '</tr>' +
      row(tail('3', g)) +
      row([2, '10:15-11:45', 'C', ...tail('общая', '', 'нет')]) +
      '<tr><td colspan="10">Итого</td></tr>',
  );
  assert.deepEqual(
    r.facts.map((f) => f.subject),
    ['a', 'b', 'b', 'c'],
  );
  assert.equal(calculate(snap(r))['plan.classes'].value, 2);
  const s = snapshot(scope, period, [r], undefined, [
    { program: 'p', group: 'b', subject: 'b', subgroup: '2', days: day },
  ]);
  const m = calculate(s);
  assert.deepEqual(
    resolveSlots(s.facts, period).lessons.map((l) => l.subject),
    ['b', 'c'],
  );
  assert.equal(m['presence.time'].value, 3600);
  assert.equal(m['presence.unknown'].value, 1);
  assert.equal(m['timing.lost_end'].value, 1800);
  assert.equal(m['presence.ratio'].value, (100 * 3600) / 5400);
});
test('known, zero, conflict and bounds', () => {
  const r = attendance(
    lesson(1, '08:00-09:30', seg('g', '08:00 - 09:30')) +
      lesson(2, '10:00-11:30', seg('r', '10:00 - 11:30')) +
      lesson(3, '12:00-13:30', seg('r', '12:00 - 13:30') + seg('g', '12:10 - 13:00')),
  );
  const m = calculate(snap(r));
  assert.equal(m['presence.ratio'].value, 50);
  assert.equal(m['presence.other_only'].value, 1);
  assert.deepEqual(m['presence.bounds'].bounds, { low: 100 / 3, high: 200 / 3 });
  assert.equal(m['presence.known'].value, 2);
});
test('strict timing threshold, incomplete scale and 75%', () => {
  const m = calculate(
    snap(
      attendance(
        lesson(
          1,
          '08:00-09:30',
          seg('gr', '08:00 - 08:05') + seg('g', '08:05 - 09:24') + seg('gr', '09:24 - 09:30'),
        ),
      ),
    ),
  );
  assert.equal(m['timing.late'].value, 0);
  assert.equal(m['timing.early'].value, 1);
  assert.equal(
    calculate(snap(attendance(lesson(1, '08:00-09:30', seg('g', '08:00 - 09:00')))))[
      'presence.ratio'
    ].value,
    null,
  );
  const v = calculate(
    snap(
      attendance(lesson(1, '08:00-09:20', seg('g', '08:00 - 09:00') + seg('gr', '09:00 - 09:20'))),
    ),
  );
  assert.equal(v['presence.threshold'].value, 100);
  assert.equal(v['presence.all'].value, 0);
});
test('transfer effective day is distinct from document date', () => {
  const r = deliver(
    'study',
    table(
      'HistoryStudyTable',
      ['Группа', 'Формулировка', 'Дата приказа'],
      [
        ['A', 'Зачислить с 01.09.2025', '28.08.2025'],
        ['B', 'Перевести в группу с 10.03.2026', '05.03.2026'],
      ],
    ),
  );
  const ms = snap(r).facts.filter((f) => f.kind === 'membership');
  assert.equal(ms[0].until, '2026-03-10');
  assert.equal(ms[1].from, ms[0].until);
  assert.equal(calculate(snap(r))['study.moves'].value, 1);
});
test('ten logical columns, negative marks and January result', () => {
  assert.deepEqual(mark('не зачтено'), { type: 'binary', pass: false });
  assert.deepEqual(mark('неудовлетворительно'), { type: 'five', value: 2 });
  assert.equal(mark('5', 'хорошо').type, 'conflict');
  const r = deliver(
    'progress',
    '<table class="progress_table"><tr><td rowspan=3>3</td>' +
      cells(['A', 'экзамен', 5, '—', '—', 0, 'неудовлетворительно', '11.03.2026', 'Teacher']) +
      '</tr>' +
      row(['B', 'зачёт', 3, 0, 4, 0, 'з', '12.03.2026', 'Teacher']) +
      row(['C', 'зачёт', '—', 0, '—', 0, '5', '20.01.2027', 'Teacher']) +
      '</table>',
  );
  const m = calculate(snap(r));
  assert.equal(r.facts[1].term, '3');
  assert.equal(r.facts[0].posted, '2026-03-11');
  assert.equal(r.facts[0].modules[0].skips, null);
  assert.equal(m['grade.mean'].value, 2);
  assert.equal(m['grade.passed'].value, 1);
  assert.equal(m['module.growth'].value, 1);
  assert.equal(JSON.stringify(r).includes('Teacher'), false);
});
test('visibility, duplicate and year-only date', () => {
  const paper = ['Доклад', '2026', 'Утверждено', 'Да'];
  const r = deliver(
    'portfolio',
    '<h3>Публикации</h3>' +
      table(
        'papers',
        ['Название', 'Год', 'Статус', 'На сайт'],
        [paper, paper, ['Работа', '2026', 'Утверждено', 'Нет']],
      ),
  );
  const s = snap(r),
    m = calculate(s);
  assert.equal(m['portfolio.items'].value, 2);
  assert.equal(m['portfolio.calendar'].value, 0);
  const chosen = s.facts.map((f) => f.key);
  const card = publicCard(s, chosen, ['portfolio.papers', 'portfolio.items', 'story.research']);
  assert.deepEqual(
    card.map((x) => x.value),
    [1, true],
  );
  assert.deepEqual(
    publicCard(
      s,
      [chosen.find((k) => s.facts.find((f) => f.key === k).visibility === 'private')],
      ['story.research', 'portfolio.papers'],
    ),
    [],
  );
});
test('statement duplicates, filing date and independent refresh', () => {
  const rows = ['2025', '2025', '2026', '2026', '2026'].map((y, i) => [
    i,
    '01.03.' + y,
    'Исполнено',
  ]);
  const r = deliver(
    'statements',
    table('list_statements', ['Номер', 'Дата подачи', 'Статус'], [...rows, rows[2]]),
  );
  const first = snap(scud(good));
  const err = deliver('scud', '', day, { ok: false, reason: 'network' });
  const updated = snapshot(scope, period, [r, err], first);
  const m = calculate(updated);
  assert.equal(m['services.requests'].value, 3);
  assert.equal(m['campus.time'].value, 7200);
  assert.equal(m['campus.time'].stale, true);
  assert.equal(m['services.requests'].stale, false);
  assert.throws(() => snapshot({ ...scope, profile: 'other' }, period, [r]));
  assert.deepEqual(calculate(updated), m);
});
test('new complete date replaces old visits and is independent of arrival order', () => {
  const first = scud(good);
  const second = deliver(
    'scud',
    form('visits_passdate') +
      legend +
      graph(seg('gr', '00:00 - 10:00') + visit('10:00', '11:00') + seg('gr', '11:00 - 24:00')),
    day,
    { received: '2026-12-26T12:01:00' },
  );
  assert.deepEqual(snap(first, second), snap(second, first));
  const updated = snapshot(scope, period, [second], snap(first));
  assert.equal(calculate(updated)['campus.time'].value, 3600);
  assert.equal(updated.facts.filter((f) => f.kind === 'edge').length, 2);
  const partial = scud(visit('09:00', '11:00'));
  const kept = snapshot(
    scope,
    period,
    [{ ...partial, coverage: { ...partial.coverage, received: '2026-12-26T12:02:00' } }],
    updated,
  );
  assert.equal(calculate(kept)['campus.time'].value, 3600);
  assert.equal(calculate(kept)['campus.time'].stale, true);
});
test('empty statement list deletes previous rows, unrecognised page preserves them', () => {
  const prev = snap(
    deliver(
      'statements',
      table('list_statements', ['Номер', 'Дата подачи'], [['abc', '01.05.2026']]),
    ),
  );
  const failed = snapshot(
    scope,
    period,
    [deliver('statements', '<p class="empty">Нет данных</p>')],
    prev,
  );
  assert.equal(calculate(failed)['services.requests'].value, 1);
  const erased = snapshot(
    scope,
    period,
    [deliver('statements', '<h2>Заявления</h2><p class="empty">Нет данных</p>')],
    failed,
  );
  assert.equal(calculate(erased)['services.requests'].value, 0);
});
test('invalid span, missing legend, and group mismatch do not prove zero', () => {
  const bad = attendance('<tr><td rowspan="5">11.03.2026</td></tr>');
  assert.ok(bad.coverage.issues.some((i) => i.code === 'badSpan'));
  const no = deliver('scud', form('visits_passdate') + graph(good), day);
  assert.ok(no.coverage.issues.some((i) => i.code === 'legend'));
  assert.equal(calculate(snap(no))['campus.time'].value, null);
  const mismatch = deliver(
    'attendance',
    form('attendance_date') +
      '<table class="attendance_table" data-group="a">' +
      lesson(1, '08:00-09:00', '') +
      '</table>',
    day,
  );
  assert.deepEqual(mismatch.coverage.missing, [day]);
  assert.equal(mismatch.facts.length, 0);
});
test('first year, calendar boundary and ongoing lesson', () => {
  const study = deliver(
    'study',
    table(
      'HistoryStudyTable',
      ['Группа', 'Формулировка', 'Дата приказа'],
      [['B', 'Зачислить с 01.09.2026', '28.08.2026']],
    ),
  );
  const final = { ...period, cutoff: '2027-01-01T00:00:00' };
  assert.equal(calculate(snapshot(scope, final, [study]))['study.active'].value, 122);
  const current = deliver(
    'attendance',
    form('attendance_date', '26.12.2026') +
      legend +
      '<table class="attendance_table" data-group="b">' +
      lesson(1, '11:00-12:30', '').replace('11.03.2026', '26.12.2026') +
      '</table>',
    { from: '2026-12-26', until: '2026-12-27' },
  );
  assert.equal(resolveSlots(current.facts, period).lessons.length, 0);
  const snapshotData = snap(scud(good));
  const visit = snapshotData.facts.find((f) => f.kind === 'visit');
  visit.start.at = '2026-12-31T23:50:00';
  visit.end.at = '2027-01-01T00:20:00';
  const dec = { ...final, cutoff: '2027-01-02T00:00:00' };
  const jan = { ...dec, bounds: { from: '2027-01-01', until: '2028-01-01' } };
  assert.equal(calculate({ ...snapshotData, period: dec })['campus.time'].value, 600);
  assert.equal(calculate({ ...snapshotData, period: jan })['campus.time'].value, 1200);
});
test('one minute is partial and co-teachers share one slot', () => {
  const g = seg('g', '08:00 - 08:01') + seg('gr', '08:01 - 09:30');
  const a = lesson(1, '08:00-09:30', g);
  const s = snap(attendance(a + a.replace('>T<', '>U<')));
  const m = calculate(s);
  assert.equal(m['plan.duration'].value, 5400);
  assert.equal(m['subject.teachers'].value, 2);
  assert.equal(m['presence.partial'].value, 1);
  assert.equal(m['presence.all'].value, 0);
  assert.equal(m['presence.threshold'].value, 0);
});
test('day partition, weekend and heat totals', () => {
  const m = calculate(
    snap(scud(good), attendance(lesson(1, '09:30-10:30', seg('g', '09:30 - 10:30')))),
  );
  assert.equal(m['day.share'].value, 50);
  assert.equal(
    ['before', 'after', 'between', 'during', 'free'].reduce((t, k) => t + m['day.' + k].value, 0),
    m['campus.time'].value,
  );
});
test('course with four competencies is still one course', () => {
  const educ = deliver(
    'educ',
    table(
      'educproc_tab',
      ['Семестр', 'Дисциплина', 'Компетенция', 'З.е.'],
      [1, 2, 3, 4].map((i) => [3, 'A', 'K' + i, 3]),
    ).replace('<table', '<table data-plan="v1"'),
  );
  const m = calculate(snap(educ));
  assert.equal(m['educ.subjects'].value, 1);
  assert.equal(m['educ.edges'].value, 4);
  assert.equal(m['educ.credits'].value, null); // A planned credit is not an earned one.
  assert.equal(m['educ.breadth'].value, 4);
});
test('negative, empty and missing values stay distinct', () => {
  assert.equal(mark('—').type, 'blank');
  assert.equal(mark('неявка').type, 'absent');
  assert.equal(mark('н/з').pass, false);
  assert.equal(mark('что-то').type, 'unknown');
  assert.equal(calculate(snap())['grade.mean'].value, null);
  assert.equal(calculate(snap())['presence.ratio'].value, null);
});
test('only explicitly approved public records affect export', () => {
  const html =
    '<h3>Публикации</h3>' +
    table(
      'papers',
      ['Название', 'Год', 'Статус', 'На сайт'],
      [
        ['Secret', '2026', 'Утверждено', 'Нет'],
        ['Hidden', '2026', 'Утверждено', '—'],
        ['Unknown', '2026', '—', 'Да'],
      ],
    );
  const s = snap(deliver('portfolio', html));
  assert.deepEqual(
    publicCard(
      s,
      s.facts.map((f) => f.key),
      ['portfolio.papers', 'story.research', 'portfolio.public'],
    ),
    [],
  );
  assert.doesNotMatch(JSON.stringify(s), /secret|hidden/i);
});
test('module-only results and January marks follow the chosen term', () => {
  const r = deliver(
    'progress',
    '<table class="progress_table">' +
      row([3, 'A', 'экзамен', 5, 0, 5, 0, 5, '20.01.2027', 'X']) +
      row([3, 'B', 'экзамен', 3, 0, 4, 0, 5, '20.01.2027', 'X']) +
      row([4, 'C', 'экзамен', 3, 0, 4, 0, 3, '20.01.2027', 'X']) +
      '</table>',
  );
  const p = { ...period, cutoff: '2027-02-01T00:00:00', mode: 'term' };
  assert.equal(calculate(snapshot(scope, p, [r]))['grade.mean'].value, 5);
  assert.equal(
    calculate(snapshot(scope, { ...p, terms: ['3', '4'] }, [r]))['grade.mean'].value,
    13 / 3,
  );
});
test('equal-time conflicting versions do not silently win by delivery order', () => {
  const a = scud(good),
    b = scud(seg('gr', '00:00 - 10:00') + visit('10:00', '11:00') + seg('gr', '11:00 - 24:00'));
  const s = snap(a, b);
  assert.deepEqual(s, snap(b, a));
  assert.equal(calculate(s)['campus.time'].value, null);
  assert.ok(s.parts.flatMap((c) => c.issues).some((i) => i.code === 'conflict'));
});
test('changed headers block positional interpretation', () => {
  const r = deliver(
    'progress',
    table(
      'progress_table',
      ['Семестр', 'Предмет', 'Контроль', '1', '2', '3', '4', 'Итог', 'Преподаватель', 'Дата'],
      [[3, 'A', 'экзамен', 5, 0, 4, 0, 5, 'T', '11.03.2026']],
    ),
  );
  assert.equal(r.coverage.status, 'error');
  assert.equal(r.facts.length, 0);
});
test('archive and dialogue failures are not legitimate zeros', () => {
  const dlg = deliver(
    'dialogs',
    '<script>window.lk_messenger.dialogs = {"data":[{"id":"X","comp_types":[{"comp_type_name":"преподаватель"}]}],"is_more_available":true};</script>',
  );
  assert.equal(dlg.coverage.status, 'partial');
  assert.equal(calculate(snap(dlg))['services.dialogs'].value, 1);
  const wrong = deliver('dialogs', 'Страница не найдена');
  assert.equal(calculate(snap(wrong))['services.dialogs'].value, null);
});
