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
  t.mock.method(Date, 'now', () => (time += 10000));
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
