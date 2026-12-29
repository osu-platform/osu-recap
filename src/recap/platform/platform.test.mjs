test('network, temporary HTTP and rate limits retry the same read with bounded waits', async (t) => {
  const { Direct } = await import('./transport.ts');
  time += 200000;
  t.mock.method(Date, 'now', () => time);
  t.mock.method(globalThis, 'setTimeout', (cb, ms) => {
    if (ms !== 30000) {
      time += ms;
      queueMicrotask(cb);
    }
    return undefined;
  });
  const sequence = [429, 503, 200, 0, 200, 403];
  const starts = [];
  t.mock.method(globalThis, 'fetch', async () => {
    starts.push(time);
    const status = sequence.shift();
    if (!status) throw new TypeError('offline');
    return new Response(main, { status, headers: status === 429 ? { 'Retry-After': '21' } : {} });
  });
  const events = [];
  const d = new Direct(creds, new AbortController().signal, (_, phase) => events.push(phase));
  await d.verify('a');
  await d.verify('a');
  await assert.rejects(d.verify('a'), /denied/);
  const waits = starts.slice(1).map((v, i) => v - starts[i]);
  assert.equal(waits[0], 21000);
  assert.ok(waits[1] >= 8000 && waits[1] < 8600);
  assert.equal(waits[2], 6000);
  assert.ok(waits[3] >= 6000 && waits[3] < 6600);
  assert.equal(waits[4], 6000);
  assert.equal(events.filter((x) => x === 'retry').length, 3);
  assert.equal(sequence.length, 0);
});
test('abort during retry does not resubmit credentials', async (t) => {
  time += 200000;
  t.mock.method(Date, 'now', () => time);
  const { Direct } = await import('./transport.ts');
  const controller = new AbortController();
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    throw Error('offline');
  });
  const d = new Direct(creds, controller.signal, (_, phase) => {
    if (phase === 'retry') controller.abort();
  });
  await assert.rejects(d.verify('a'), { name: 'AbortError' });
  assert.equal(requests, 1);
});
import test from 'node:test';
import assert from 'node:assert/strict';
import { RecapSession, connect } from './index.ts';
import { parsePage } from './transport.ts';
import { recapSources } from './session.ts';
import { gradesData } from '../opening/grades.js';
import { weekdayData } from '../opening/records.js';
import { campusTimeline } from '../opening/seasonPass.js';
test('prepared media uses only the selected host, without uploading an image', async () => {
  const tg = await connect({
    kind: 'telegram',
    sdk: {
      ready() {},
      expand() {},
      isVersionAtLeast: () => true,
      shareMessage: (id, done) => done(id === 'ready'),
    },
  });
  assert.equal(await tg.sharePrepared({ telegramId: 'ready' }), 'shared');
  assert.equal(await tg.sharePrepared({ telegramId: 'cancel' }), 'cancelled');
  const max = await connect({
    kind: 'max',
    sdk: {
      shareMaxContent: async ({ mid }) => ({ status: mid === 'ready' ? 'shared' : 'cancelled' }),
    },
  });
  assert.equal(await max.sharePrepared({ mid: 'ready', chatType: 'CHAT' }), 'shared');
  await assert.rejects(max.sharePrepared({ telegramId: 'ready' }), /unsupported/);
  const missing = await connect({
    kind: 'vk',
    sdk: {
      send: async () => {
        throw Error('disabled');
      },
    },
  });
  assert.equal(missing.kind, 'browser');
});
const period = {
  campaign: '2026',
  mode: 'calendar',
  bounds: { from: '2026-03-11', until: '2026-03-12' },
  zone: 'Asia/Yekaterinburg',
  terms: [],
  calendar: 'unknown',
  cutoff: '2026-03-12T00:00:00',
};
const creds = { login: 'only-test', password: 'synthetic-pass' };
const main =
  '<div class=fio><a>Test Name</a></div><div class=grplist__title>G</div><table class=HistoryStudyTable>' +
  '<tr><th>Группа</th><th>Формулировка</th><th>Дата приказа</th></tr>' +
  '<tr><td>G</td><td>Зачислить с 01.09.2025</td><td>28.08.2025</td></tr></table>';
const table =
  '<table class=progress_table><tr>' +
  [3, 'A', 'экзамен', 5, 0, 5, 0, 5, '11.03.2026', 'Teacher']
    .map((v) => '<td>' + v + '</td>')
    .join('') +
  '</tr></table>';
let time = Date.now();
function mock(t, handler) {
  t.mock.method(Date, 'now', () => (time += 20000));
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({ url, init });
    return new Response(handler(requests.length), {
      headers: { 'Content-Type': 'text/html;charset=utf-8' },
    });
  });
  return requests;
}
test('direct POST, selective update, recompute, clear', async (t) => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, () => main + table);
  const options = { period, sources: ['progress'] };
  const a = await s.login(creds, options);
  const b = await s.refresh(options);
  assert.equal(a.data.facts[0].key, b.data.facts[0].key);
  assert.equal(s.recalculate()['grade.mean'].value, 5);
  assert.equal(requests.length, 2);
  for (const { url, init } of requests) {
    assert.match(url, /^https:\/\/www\.osu\.ru\/iss\/lks\/index\.php(\?page=progress)?$/);
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal(init.method, 'POST');
    assert.equal(init.body.get('psw'), creds.password);
  }
  assert.doesNotMatch(JSON.stringify(b), /synthetic-pass|only-test|Teacher|Test Name|<table/);
  s.logout();
  assert.equal(s.data, undefined);
  await assert.rejects(s.refresh(options), /auth/);
});
test('unverified, login, limit, changed profile stop the series', async (t) => {
  const pages = [
    '<b>OK</b>',
    '<b>OK</b>',
    '<input name=login><input name=psw>',
    ...Array(3).fill('Вы слишком часто пытаетесь входить в систему'),
    main,
    main.replace('Test Name', 'Other'),
  ];
  const requests = mock(t, (n) => pages[n - 1]);
  const s = new RecapSession();
  t.after(() => s.dispose());
  for (const code of [/unverified/, /auth/, /limit/, /accountChanged/]) {
    await assert.rejects(s.login(creds, { period, sources: ['study', 'progress'] }), code);
    if (code.test('limit')) {
      assert.equal(requests.length, 6);
      time += 120000;
    }
  }
  assert.equal(requests.length, 8);
  assert.equal(s.authorized, false);
});
test('inclusive filter dates and restoration', async (t) => {
  const form = (d) =>
    '<input name=visits_passdate_from value="' +
    d +
    '"><input name=visits_passdate_to value="' +
    d +
    '">';
  const requests = mock(t, (n) => (n === 1 ? main : n === 3 ? visit : form('02.01.2026')));
  const s = new RecapSession();
  t.after(() => s.dispose());
  await s.login(creds, { period, sources: ['scud'] });
  assert.equal(requests.length, 4);
  assert.equal(requests[2].init.body.get('visits_passdate_to'), '11.03.2026');
  assert.equal(requests[3].init.body.get('visits_passdate_from'), '02.01.2026');
});
const oneDay = '11.03.2026';
const filter = (prefix, date = oneDay) =>
  ['from', 'to'].map(end => '<input name="' + prefix + '_' + end + '" value="' + date + '">').join('');
const visit = filter('visits_passdate') +
  '<div class="legend"><i class="p-g">В учебном корпусе занятия</i></div>' +
  '<div class="day_graph"><span class="date_visit">11.03.2026</span><div class="peaces-container">' +
  '<div class="p-g" title="09:00 (X: 1) - 11:00 (Y: 1)"></div></div></div>';
const row = cells => '<tr>' + cells.map(c => '<td>' + c + '</td>').join('') + '</tr>';
const course = [oneDay, 2, '09:40-11:10', 'Анализ (лк)', 'общая', '101'];
const journal = filter('attendance_date') + '<table class="attendance_table" data-group="G">' +
  row([...course, 'нет', 'A', '', '—']) + '</table>';
const timetable = '<input name="start_date" value="11.03.2026"><input name="end_date" value="24.03.2026">' +
  '<table class="timetable" data-group="G">' + row([...course, 'A']) + '</table>';
test('recap returns after journal restoration and reuses an exact visit filter', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('attendance_date', '02.01.2026');
  const responses = [main, visit, '<broken>', table, original, journal, original];
  const requests = mock(t, n => responses[n-1]);
  const result = await s.login(creds, {period, sources:recapSources});
  assert.ok(result.data.facts.some(f => f.kind === 'visit'));
  assert.deepEqual(requests.map(r => new URL(r.url).searchParams.get('page')),
    [null, 'personal', 'progress', 'progress', 'attendance', 'attendance', 'attendance']);
  assert.equal(gradesData(result.data).mean, 5);
  assert.equal(requests[6].init.body.get('attendance_date_from'), '02.01.2026');
  assert.equal(result.data.facts.find(f => f.kind === 'lesson').origin, 'attendance');
});
test('unavailable journal falls back to the timetable and restores its original date', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = '<input name="start_date" value="02.01.2026">';
  const requests = mock(t, n => [main, main, main, original, timetable, original, main, main, main][n-1]);
  const result = await s.login(creds, {period, sources:['attendance', 'schedule']});
  assert.equal(requests.length, 6);
  assert.equal(requests[4].init.body.get('start_date'), oneDay);
  assert.equal(requests[5].init.body.get('start_date'), '02.01.2026');
  assert.equal(result.data.facts.find(f => f.kind === 'lesson').origin, 'schedule');
  await s.refresh({period,sources:['attendance','schedule']});
  assert.equal(requests.length,9);
  assert.ok(s.data.facts.some(f => f.kind === 'lesson' && f.origin === 'schedule'));
});
test('automatic fallback is bounded, explicit timetable refresh covers the whole period', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => n <= 3 || n === 9 ? main :
    '<input name="start_date" value="01.01.2026"><input name="end_date" value="31.12.2026"><div class="empty">Нет данных о занятиях</div>');
  const year = { ...period, bounds:{from:'2026-01-01',until:'2027-01-01'}, cutoff:'2026-12-27T00:00:00' };
  await s.login(creds, {period:year, sources:['attendance','schedule']});
  assert.equal(requests.length, 8);
  await s.refresh({period:year, sources:['schedule']});
  assert.equal(requests.length, 8 + 1 + 2 + 25);
});
test('an exhausted journal rate limit marks filter risk and retains campus data', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => [main,visit,table,filter('attendance_date','02.01.2026')][n-1] ?? 'Вы слишком часто пытаетесь входить в систему');
  const events = [];
  const result = await s.login(creds, {period, sources:recapSources, progress:(key,phase) => events.push([key,phase])});
  assert.equal(result.interrupted.message,'limit');
  assert.ok(s.authorized);
  assert.ok(s.data.facts.some(f => f.kind === 'visit'));
  assert.deepEqual(events.at(-1), ['attendance','restoreFailed']);
  assert.equal(requests.length,8);
  assert.equal(gradesData(result.data).mean, 5);
  time += 120000;
});
test('one absent date must not remove a quarter of verified visits from the weekday race', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('visits_passdate', '02.01.2025');
  const day = date => {
    const end = date === '30.03.2026' ? '14:00' : date === '01.04.2026' ? '12:00' : '11:00';
    return `<div class="day_graph"><span class="date_visit">${date}</span><div class="peaces-container">
      <div class="p-gr" title="00:00 - 09:00"></div>
      <div class="p-g" title="09:00 (X: 1) - ${end} (Y: 1)"></div>
      <div class="p-gr" title="${end} - 24:00"></div></div></div>`;
  };
  const page = (from, to, dates) => filter('visits_passdate', from).replace('_to" value="' + from, '_to" value="' + to) +
    '<div class="legend"><i class="p-g">В учебном корпусе занятия</i><i class="p-gr">Нет отметки</i></div>' +
    dates.map(day).join('');
  const first = page('29.03.2026','31.03.2026',['30.03.2026','31.03.2026']);
  const second = page('01.04.2026','02.04.2026',['01.04.2026','02.04.2026']);
  const gap = page('29.03.2026','29.03.2026',['29.03.2026']);
  const requests = mock(t, n => [main,original,first,second,gap,original][n-1] ?? original);
  const result = await s.login(creds, {sources:['scud'], period:{...period,
    bounds:{from:'2026-03-29',until:'2026-04-03'},cutoff:'2026-04-03T00:00:00'}});
  const {visits} = campusTimeline(result.data);
  const race = weekdayData(result.data);
  assert.deepEqual(race.leaders, [0]); // Monday, not Wednesday from the second quarter.
  assert.equal(race.best, 5 * 3600);
  assert.deepEqual(result.incomplete, []);
  assert.equal(race.totals.reduce((a,b) => a+b), [...visits.values()].reduce((a,b) => a+b));
  assert.equal(requests[4].init.body.get('visits_passdate_from'), '29.03.2026');
  assert.equal(requests[4].init.body.get('visits_passdate_to'), '29.03.2026');
  assert.equal(requests.at(-1).init.body.get('visits_passdate_from'), '02.01.2025');
  assert.equal(visits.size, 5);
  const part = result.data.parts.find(p => p.issues.some(i => i.code === 'gap'));
  part.issues.push({code:'conflict', level:'restrict', days:null});
  assert.deepEqual(weekdayData(result.data).leaders, [2]);
  part.issues.pop();
  result.data.facts.find(f => f.kind === 'day' && f.day === '2026-03-30').scale = 'partial';
  assert.deepEqual(weekdayData(result.data).leaders, [2]);
});
test('a verified identity with a truncated first study table is retried', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => n === 1 ? main.split('<tr>')[0] : main);
  const result = await s.login(creds, {period, sources:['study']});
  assert.equal(requests.length, 2);
  assert.deepEqual(result.incomplete, []);
});
test('malformed first profile, filter and window recover without exposing partial data', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('visits_passdate', '02.01.2026');
  const replies = ['<broken>', main, '<broken>', original, filter('visits_passdate'), visit, original];
  const requests = mock(t, n => replies[n - 1]);
  const result = await s.login(creds, {period, sources:['scud']});
  assert.equal(requests.length, replies.length);
  assert.deepEqual(result.incomplete, []);
  assert.ok(result.data.facts.some(f => f.kind === 'visit'));
  assert.equal(requests.at(-1).init.body.get('visits_passdate_from'), '02.01.2026');
});

test('a failed quarter does not discard the next one or the original filter', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('visits_passdate', '02.01.2026');
  const requests = mock(t, n => {
    if (n >= 3 && n <= 5) throw Error('offline');
    return n === 1 ? main : n === 6 ? visit.replaceAll(oneDay, '01.04.2026') : original;
  });
  const result = await s.login(creds, {sources:['scud'], period:{...period,
    bounds:{from:'2026-03-31',until:'2026-04-02'},cutoff:'2026-04-02T00:00:00'}});
  assert.equal(requests.length, 7);
  assert.deepEqual(result.incomplete, ['scud']);
  assert.ok(result.data.facts.some(f => f.kind === 'visit' && f.start.at.startsWith('2026-04-01')));
  assert.equal(requests.at(-1).init.body.get('visits_passdate_from'), '02.01.2026');
});

test('even after spending all extra retries, a new window can recover', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('attendance_date', '02.01.2025');
  const requests = mock(t, n => {
    if (n === 1) return main;
    if (n === 2 || n === 14) return original;
    if (![5,8,11,13].includes(n)) throw Error('offline');
    return journal.replaceAll(oneDay, ({5:'01.01.2026',8:'01.04.2026',11:'01.07.2026',13:'01.10.2026'})[n])
      .replace(/attendance_date_to" value="[^"]+"/, 'attendance_date_to" value="31.12.2026"');
  });
  const result = await s.login(creds, {sources:['attendance'], period:{...period,
    bounds:{from:'2026-01-01',until:'2027-01-01'},cutoff:'2026-12-27T00:00:00'}});
  assert.equal(requests.length, 14);
  assert.equal(result.data.facts.filter(f => f.kind === 'lesson').length, 4);
});

test('logout after assignment only restores the original filter', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => {
    if (n === 1) return main;
    if (n === 3) { s.logout(); return visit; }
    return filter('visits_passdate', '02.01.2026');
  });
  await assert.rejects(s.login(creds, {period, sources:['scud']}), {name:'AbortError'});
  assert.equal(requests.length, 4);
  assert.equal(requests.at(-1).init.body.get('visits_passdate_from'), '02.01.2026');
  assert.equal(s.data, undefined);
});

test('timeout, invalid progress and HTTP-date cooldown recover without bypassing the server', async t => {
  const {Direct} = await import('./transport.ts');
  time += 200000;
  t.mock.method(Date, 'now', () => time);
  const starts = [];
  t.mock.method(globalThis, 'setTimeout', (cb, ms) => {
    if (ms !== 30000 || !starts.length) {
      time += ms;
      queueMicrotask(cb);
    }
  });
  let until;
  t.mock.method(globalThis, 'fetch', async (_, {signal}) => {
    starts.push(time);
    if (starts.length === 1)
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    if (starts.length === 2) {
      until = Math.ceil(time / 1000) * 1000 + 14000;
      return new Response('', {status:503, headers:{'Retry-After':new Date(until).toUTCString()}});
    }
    return new Response(starts.length === 4 ? '<broken>' : main + table);
  });
  const direct = new Direct(creds, new AbortController().signal, () => {});
  await direct.verify('a');
  await direct.verify('a', true);
  assert.equal(starts.length, 5);
  assert.ok(starts[2] >= until);
});

test('a long cooldown stops collection promptly and later attempts respect it', async t => {
  const {Direct, Limited} = await import('./transport.ts');
  time += 200000;
  t.mock.method(Date, 'now', () => time);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return new Response('', {status:429, headers:{'Retry-After':'120'}});
  });
  const direct = new Direct(creds, new AbortController().signal, () => {});
  await assert.rejects(direct.verify('a'), Limited);
  await assert.rejects(direct.verify('a'), Limited);
  assert.equal(calls, 1);
  time += 121000;
});

test('refresh preserves prior visits when all attempts to read the new filter fail', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => n === 2 ? visit : main);
  const options = {period, sources:['scud']};
  await s.login(creds, options);
  const result = await s.refresh(options);
  assert.equal(requests.length, 5);
  assert.deepEqual(result.incomplete, ['scud']);
  assert.ok(result.data.facts.some(f => f.kind === 'visit'));
});

test('logout cancels late results', async (t) => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  mock(t, () => {
    s.logout();
    return main;
  });
  await assert.rejects(s.login(creds, { period, sources: ['study'] }));
  assert.equal(s.data, undefined);
});
test('stable keys across parser instances', async () => {
  const delivery = {
    ok: true,
    request: {
      period,
      profile: 'A',
      program: null,
      group: 'g',
      part: 'p',
      run: 'r',
      days: null,
      source: 'progress',
      view: null,
      page: null,
    },
    received: period.cutoff,
    http: 200,
    text: table,
  };
  const a = await parsePage(delivery);
  assert.deepEqual(a, await parsePage(delivery));
  delivery.request.profile = 'B';
  assert.notEqual(a.facts[0].key, (await parsePage(delivery)).facts[0].key);
});
test('native SDK adapters and unsupported actions', async () => {
  const calls = [];
  const tg = await connect({
    kind: 'telegram',
    sdk: {
      ready() {},
      expand() {},
      isVersionAtLeast: () => true,
      requestFullscreen: () => calls.push('full'),
      shareToStory: (url) => calls.push(url),
    },
  });
  await tg.fullscreen();
  await tg.postStory({ url: 'https://example.org/a.png' });
  const vk = await connect({
    kind: 'vk',
    sdk: { send: async (m) => calls.push(m), supportsAsync: async () => true },
  });
  await vk.postStory({ base64: 'TEST' });
  const max = await connect({
    kind: 'max',
    sdk: { shareMaxContent: async () => calls.push('max') },
  });
  await max.shareLink('https://example.org');
  await assert.rejects(max.postStory({ base64: 'TEST' }), /unsupported/);
  assert.deepEqual(calls, [
    'full',
    'https://example.org/a.png',
    'VKWebAppInit',
    'VKWebAppShowStoryBox',
    'max',
  ]);
});
