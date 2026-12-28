import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBook,
  openingData,
  openBook,
  move,
  playback,
  createReader,
  previewCard,
} from './index.ts';
import { sample, scope } from './sample.mjs';
const get = (b, id) => b.pages.find((p) => p.id === id);
test('вступление независимо от порога карты и повторов входа', () => {
  const s = sample();
  assert.equal(get(buildBook(s), 'place.buildings'), undefined);
  assert.deepEqual(openingData(s), { year: 2026, visited: [3] });
  const entries = s.facts.filter((f) => f.direction === 'in');
  for (const f of entries) f.location.building = 'неизвестно';
  entries[0].location.building = 'корп. 13А';
  assert.deepEqual(openingData(s).visited, []);
  entries[1].location.building = '№ 06';
  assert.deepEqual(openingData(s).visited, [6]);
  entries[1].time.at = s.period.cutoff;
  assert.deepEqual(openingData(s).visited, []);
  entries[1].time.at = '2025-12-31T12:00:00';
  assert.deepEqual(openingData(s).visited, []);
  entries[1].time.at = '2026-01-01T12:00:00';
  s.facts.find((f) => f.kind === 'membership').from = '2026-02-01';
  assert.deepEqual(openingData(s).visited, []);
  s.facts = s.facts.filter((f) => f.direction === 'out');
  for (const f of s.facts) f.location = { building: '17', gate: '1' };
  assert.deepEqual(openingData(s).visited, []);
  s.facts = [];
  assert.deepEqual(openingData(s).visited, []);
});
test('карта использует только входы периода и не раскрывает ключи точек', () => {
  const s = sample();
  const entries = s.facts.filter((f) => f.direction === 'in');
  entries[0].point.building = 'private-key';
  entries[0].location.building = 'Корпус № 6';
  entries[1].location.building = 'корп.13а';
  const exit = s.facts.find((f) => f.direction === 'out');
  exit.location = { building: '17', gate: '1' };
  entries[2].time.at = s.period.cutoff;
  entries[2].location.building = '20';
  const map = () => get(buildBook(s), 'place.buildings');
  assert.deepEqual(map().buildings, ['3', '6', '13А']);
  for (const f of entries) delete f.location;
  assert.deepEqual(map().buildings, []);
});
test('дни, полка, интервалы и входной турникет проходят через настоящее ядро', () => {
  const book = buildBook(sample(), {
    gateLabel: () => ({ building: '3', gate: '2' }),
  });
  assert.equal(get(book, 'gate').gate.count, 86);
  assert.equal(get(book, 'longest').longest.date, '2026-10-14');
  assert.deepEqual(
    get(book, 'extra').details.map((x) => x.value / 3600),
    [184, 42, 56, 64, 22, 416],
  );
  assert.equal(get(book, 'campus.time').headline, '600 ч');
  assert.equal(get(book, 'campus.days').headline, '120');
  assert.equal(get(book, 'gate').headline, '86 из 148');
  assert.equal(get(book, 'rhythm').headline, '72 из 120');
  assert.ok(get(book, 'rhythm.after'));
  assert.ok(get(book, 'campus.weekend'));
  assert.ok(get(book, 'campus.streak'));
  assert.equal(new Set(book.pages.map((p) => p.id)).size, book.pages.length);
  assert.equal(get(book, 'weekday').bars[2], 136 * 3600);
  assert.deepEqual(get(book, 'longest').intervals, [
    ['08:10', '12:40'],
    ['13:20', '18:50'],
  ]);
  assert.equal(book.persona.name, 'Хранитель среды');
  assert.ok(!book.awards.some((a) => a.id === 'early'));
  assert.ok(book.awards.length <= 3);
  assert.equal(book.pages.at(-1).seconds, null);
  assert.ok(!JSON.stringify(book).includes('gate-key'));
});
test('порядок строк не меняет страницы', () => {
  const s = sample(),
    a = buildBook(s);
  s.facts.reverse();
  assert.deepEqual(buildBook(s), a);
});
test('частичная история не даёт титул и скрывает неподтверждённое', () => {
  const s = sample();
  s.parts[0].status = 'partial';
  const b = buildBook(s);
  assert.equal(b.persona, null);
  assert.equal(get(b, 'campus.days').limited, true);
  assert.equal(get(b, 'presence'), undefined);
  assert.deepEqual(previewCard(s, ['campus.days']), []);
});
test('пусто, ошибка и старая копия различаются', () => {
  const s = sample();
  s.staleParts = ['scud'];
  assert.equal(get(buildBook(s), 'campus.time').stale, true);
  assert.deepEqual(previewCard(s, ['campus.time']), []);
  s.facts = [];
  assert.equal(buildBook(s).state, 'empty');
  s.parts.forEach((p) => (p.status = 'error'));
  assert.equal(buildBook(s).state, 'unavailable');
});
test('закрытие подробностей сохраняет паузу, финал не перелистывается', () => {
  const b = buildBook(sample());
  let x = openBook(b, true);
  assert.equal(playback(x).delayMs, null);
  x = move(x, 'again');
  assert.equal(playback(x).delayMs, 5000);
  while (playback(x).page.id !== 'campus.time') x = move(x, 'next');
  x = move(move(x, 'pause'), 'details');
  assert.equal(x.panel, 'details');
  assert.equal(move(x, 'tick'), x);
  x = move(x, 'close');
  assert.equal(playback(x).delayMs, null);
  x = move(x, 'pause');
  for (let i = 0; i < 30; i++) x = move(x, 'tick');
  assert.equal(playback(x).page.id, 'final');
});
test('смена профиля и выход во время обновления', async () => {
  const reader = createReader();
  await reader.load(async () => sample());
  assert.deepEqual(
    reader.preview(['campus.time', 'grade.mean']).map((x) => x.key),
    ['campus.time'],
  );
  const delayed = reader.load(async () => sample(), {}, true);
  reader.clear();
  assert.equal(await delayed, null);
  assert.equal(reader.recalculate(), null);
  await reader.load(async () => sample());
  await assert.rejects(
    reader.load(
      async () => ({ ...sample(), scope: { ...scope, profile: 'second' } }),
      {},
      true,
    ),
    /accountChanged/,
  );
  assert.equal(reader.recalculate(), null);
});
test('портфолио без СКУД, приватное достижение не попадает на открытку', () => {
  const s = sample();
  s.parts[0].request.source = 'portfolio';
  s.facts = [
    {
      kind: 'achievement',
      key: 'private',
      visibility: 'private',
      fields: ['research'],
      issues: [],
      date: { type: 'year', year: 2026 },
      completed: 'yes',
      approval: 'accepted',
      archived: 'no',
      category: 'paper',
      paper: 'p',
      pages: 1,
      journal: null,
    },
  ];
  s.facts.push({
    ...s.facts[0],
    key: 'talk',
    category: 'talk',
    talk: 't',
    conference: 'conf',
    date: { type: 'day', day: '2026-03-16' },
  });
  const b = buildBook(s);
  assert.ok(get(b, 'portfolio.papers'));
  assert.ok(get(b, 'portfolio.talks'));
  assert.equal(b.persona?.id, 'research');
  assert.ok(!get(b, 'campus.time'));
  assert.deepEqual(previewCard(s, ['portfolio.papers'], ['private']), []);
});

test('спорная пара не скрывает истории за остальные дни', () => {
  const s = sample();
  const lesson = s.facts.find((f) => f.kind === 'lesson');
  lesson.common = 'unknown';
  lesson.subgroup = 'unconfirmed';
  const b = buildBook(s);
  assert.ok(get(b, 'plan.classes'));
  assert.ok(get(b, 'plan.windows'));
  assert.equal(get(b, 'plan.one'), undefined);
});

test('сентябрь начинается с проверенной отметки и не заменяется февралём', () => {
  const s = sample();
  const first = get(buildBook(s), 'arrival');
  assert.equal(first.title, 'Первый вход в сентябре');
  assert.equal(first.headline, '1 сентября');
  const day = s.facts.find((f) => f.kind === 'day' && f.day === '2026-09-01');
  day.scale = 'partial';
  assert.equal(get(buildBook(s), 'arrival'), undefined);
  day.scale = 'usable';
  s.staleParts = ['scud'];
  assert.equal(get(buildBook(s), 'arrival'), undefined);
  s.staleParts = [];
  s.facts = s.facts.filter((f) => !f.time?.at.startsWith('2026-09'));
  assert.equal(get(buildBook(s), 'arrival'), undefined);
});
test('имя турникета берётся из входов и не попадает на открытку', () => {
  const s = sample();
  for (const f of s.facts)
    if (f.location) f.location = { building: 'корп.7', gate: 'т.4' };
  const gate = get(buildBook(s), 'gate').gate;
  assert.equal(gate.building, 'Корпус № 7');
  assert.equal(gate.gate, 'Турникет № 4');
  assert.doesNotMatch(
    JSON.stringify(previewCard(s, ['place.gate', 'campus.days'])),
    /т\.4|корп\.7/,
  );
  for (const f of s.facts) delete f.location;
  assert.equal(get(buildBook(s), 'gate'), undefined);
});
