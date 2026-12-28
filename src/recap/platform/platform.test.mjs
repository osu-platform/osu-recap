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
  assert.deepEqual(
    starts.slice(1).map((v, i) => v - starts[i]),
    [21000, 12000, 6000, 6000, 6000],
  );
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
  '<div class=fio><a>Test Name</a></div><div class=grplist__title>G</div><table class=HistoryStudyTable></table>';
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
      assert.equal(requests.length, 5);
      time += 120000;
    }
  }
  assert.equal(requests.length, 7);
  assert.equal(s.authorized, false);
});
test('inclusive filter dates and restoration', async (t) => {
  const form = (d) =>
    '<input name=visits_passdate_from value="' +
    d +
    '"><input name=visits_passdate_to value="' +
    d +
    '">';
  const requests = mock(t, (n) => (n === 1 ? main : form(n === 3 ? '11.03.2026' : '02.01.2026')));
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
test('recap shows visits before the journal and does not request covered weeks', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = filter('attendance_date', '02.01.2026');
  const responses = [main, visit, visit, visit, original, journal, original];
  const requests = mock(t, n => responses[n-1]);
  let preview;
  const result = await s.login(creds, {period, sources:recapSources, onCampusReady(data) {
    assert.equal(requests.length, 4);
    preview = data;
  }});
  assert.ok(preview.facts.some(f => f.kind === 'visit'));
  assert.ok(!preview.facts.some(f => f.kind === 'lesson'));
  assert.equal(requests.length, 7);
  assert.equal(requests[6].init.body.get('attendance_date_from'), '02.01.2026');
  assert.equal(result.data.facts.find(f => f.kind === 'lesson').origin, 'attendance');
});
test('unavailable journal falls back to the timetable and restores its original date', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const original = '<input name="start_date" value="02.01.2026">';
  const requests = mock(t, n => [main, '', original, timetable, original, main, ''][n-1]);
  const result = await s.login(creds, {period, sources:['attendance', 'schedule']});
  assert.equal(requests.length, 5);
  assert.equal(requests[3].init.body.get('start_date'), oneDay);
  assert.equal(requests[4].init.body.get('start_date'), '02.01.2026');
  assert.equal(result.data.facts.find(f => f.kind === 'lesson').origin, 'schedule');
  await s.refresh({period,sources:['attendance','schedule']});
  assert.equal(requests.length,7);
  assert.ok(s.data.facts.some(f => f.kind === 'lesson' && f.origin === 'schedule'));
});
test('automatic fallback is bounded, explicit timetable refresh covers the whole period', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => n === 1 || n === 8 ? main : n === 2 ? '' :
    '<input name="start_date" value="01.01.2026"><input name="end_date" value="31.12.2026"><div class="empty">Нет данных о занятиях</div>');
  const year = { ...period, bounds:{from:'2026-01-01',until:'2027-01-01'}, cutoff:'2026-12-27T00:00:00' };
  await s.login(creds, {period:year, sources:['attendance','schedule']});
  assert.equal(requests.length, 7);
  await s.refresh({period:year, sources:['schedule']});
  assert.equal(requests.length, 7 + 1 + 2 + 26);
});
test('an exhausted journal rate limit marks filter risk and retains campus data', async t => {
  const s = new RecapSession();
  t.after(() => s.dispose());
  const requests = mock(t, n => [main,visit,visit,visit,journal][n-1] ?? 'Вы слишком часто пытаетесь входить в систему');
  const events = [];
  const result = await s.login(creds, {period, sources:recapSources, progress:(key,phase) => events.push([key,phase])});
  assert.equal(result.interrupted.message,'limit');
  assert.ok(s.authorized);
  assert.ok(s.data.facts.some(f => f.kind === 'visit'));
  assert.deepEqual(events.at(-1), ['attendance','restoreFailed']);
  assert.equal(requests.length,8);
  time += 120000;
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
