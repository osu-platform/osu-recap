import test from 'node:test';
import assert from 'node:assert/strict';
import { browserIdentity, createEvents, sender } from './events.ts';
import { eventTransport, gateway } from './eventTransport.ts';

test('only the pinned route on a live browser launch can use the mock network', async () => {
  const live = 'https://osu-platform.github.io/osu-recap/';
  const host = { kind: 'browser' };
  const calls = [];
  const state = new Map();
  const env = {
    location: new URL(live),
    localStorage: { getItem: key => state.get(key) ?? null, setItem: (key, value) => state.set(key, value) },
    fetch: async (url, options) => { calls.push({url, options}); return new Response(null, {status:204}); },
  };
  for (const url of ['', gateway + '?x', gateway + '/', gateway.replace('https:', 'http:'),
    'https://another.apigw.yandexcloud.net/events'])
    assert.equal(eventTransport(url, host, 'browser', env), undefined);
  for (const kind of ['telegram', 'max']) {
    assert.equal(eventTransport(gateway, host, kind, env), undefined);
    await eventTransport(gateway, {kind, sdk:{}}, kind, env)('open');
  }
  for (const page of ['http://127.0.0.1:5298/', live + '?demo', live + '?opening=demo', live + 'preview/'])
    assert.equal(eventTransport(gateway, host, 'browser', {...env, location:new URL(page)}), undefined);
  assert.equal(state.size, 0);
  const events = createEvents();
  events.start(eventTransport(gateway, host, 'browser', env));
  events.share();
  events.finish();
  events.finish();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls.map(c => JSON.parse(c.options.body).event), ['open', 'share', 'finish']);
  const bodies = calls.map(c => JSON.parse(c.options.body));
  assert.equal(new Set(bodies.map(b => b.browserId)).size, 1);
  assert.equal(new Set(bodies.map(b => b.eventId)).size, 3);
  assert.equal(bodies[2].openId, bodies[0].eventId);
  for (const {url, options} of calls) {
    assert.equal(url, gateway);
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    assert.equal(options.redirect, 'error');
    const body = JSON.parse(options.body);
    assert.deepEqual(Object.keys(body).sort(), body.event === 'finish'
      ? ['browserId', 'event', 'eventId', 'openId', 'platform']
      : ['browserId', 'event', 'eventId', 'platform']);
  }
});

test('storage denial, rejected requests and HTTP failures do not block or retry events', async () => {
  const host = {kind: 'browser'};
  for (const failure of ['storage', 'network', 'http']) {
    let attempts = 0;
    const events = createEvents();
    events.start(eventTransport(gateway, host, 'browser', {
      location: new URL('https://osu-platform.github.io/osu-recap/'),
      get localStorage() {
        if (failure === 'storage') throw new Error('disabled');
        return {getItem: () => null, setItem() {}};
      },
      fetch: async () => {
        attempts++;
        if (failure === 'network') throw new Error('offline');
        return new Response(null, {status:503});
      },
    }));
    events.share();
    events.finish();
    events.finish();
    events.share();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(attempts, failure === 'storage' ? 0 : 4);
  }
});

test('only signed launch data goes with miniapp events, without reading storage', async () => {
  for (const kind of ['telegram', 'max']) {
    let accessed = false;
    const requests = [];
    const send = eventTransport(gateway, {kind, sdk:{initData:'synthetic'}}, kind, {
      location: new URL('https://osu-platform.github.io/osu-recap/'),
      get localStorage() { accessed = true; throw Error('unexpected storage'); },
      fetch: async (target, options) => { requests.push({target, options}); return new Response(null, {status:204}); },
    });
    await send('open');
    assert.equal(accessed, false);
    assert.equal(requests.length, 1);
    const [{target, options}] = requests;
    assert.equal(target, gateway);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.referrerPolicy, 'no-referrer');
    const data = JSON.parse(options.body);
    assert.deepEqual(Object.keys(data).sort(), ['event', 'eventId', 'initData', 'platform']);
    assert.equal(data.platform, kind);
    assert.equal(data.initData, 'synthetic');
  }
});

test('browser reuses its UUID across documents and creates distinct event IDs', async () => {
  const state = new Map();
  const storage = { getItem: key => state.get(key) ?? null, setItem: (key, value) => state.set(key, value) };
  const calls = [];
  for (let i = 0; i < 2; i++) {
    const events = createEvents();
    events.start(sender(() => ({ ...browserIdentity(storage), initData: 'excluded' }), async body => calls.push(body)));
    events.share();
    events.finish();
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 6);
  assert.equal(state.size, 1);
  assert.equal(new Set(calls.map(c => c.browserId)).size, 1);
  assert.equal(new Set(calls.map(c => c.eventId)).size, 6);
  for (const body of calls) {
    assert.deepEqual(Object.keys(body).sort(), body.event === 'finish'
      ? ['browserId', 'event', 'eventId', 'openId', 'platform']
      : ['browserId', 'event', 'eventId', 'platform']);
    assert.equal(body.platform, 'browser');
    assert.match(body.browserId, /^[0-9a-f-]{36}$/);
    assert.match(body.eventId, /^[0-9a-f-]{36}$/);
  }
});

test('two tabs of one actor finish in reverse order with their own open IDs', async () => {
  for (const actor of [
    {platform:'browser', browserId:crypto.randomUUID()},
    {platform:'telegram', initData:'synthetic'}, {platform:'max', initData:'synthetic'},
  ]) {
    const calls = [];
    const tabs = [Promise.withResolvers(), Promise.withResolvers()];
    for (const tab of tabs) {
      const events = createEvents();
      events.start(sender(() => actor, async body => {
        calls.push(body);
        if (body.event === 'open') await tab.promise;
      }));
      events.finish();
      events.finish();
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls.map(c => c.event), ['open', 'open']);
    tabs[1].resolve();
    await new Promise(resolve => setImmediate(resolve));
    tabs[0].reject(Error('response lost'));
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls.map(c => c.event), ['open', 'open', 'finish', 'finish']);
    assert.deepEqual(calls.slice(2).map(c => c.openId), [calls[1].eventId, calls[0].eventId]);
    for (const body of calls.slice(2))
      assert.deepEqual(Object.keys(body).sort(), [...Object.keys(actor), 'event', 'eventId', 'openId'].sort());
  }
});

test('miniapps never fall back to a browser ID or include unrelated fields', async () => {
  for (const platform of ['telegram', 'max']) {
    const calls = [];
    for (const initData of ['', 'synthetic']) {
      const events = createEvents();
      events.start(sender(() => ({ platform, initData, browserId: 'excluded', other: 1 }), async body => calls.push(body)));
    }
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.length, 1);
    assert.deepEqual(Object.keys(calls[0]).sort(), ['event', 'eventId', 'initData', 'platform']);
    assert.equal(calls[0].platform, platform);
  }
});

test('one open and first finale per document, every share click, no waiting for delivery', async () => {
  const events = createEvents();
  const calls = [];
  events.finish();
  events.share();
  events.start(async event => {
    calls.push(event);
    if (event === 'open') return new Promise(() => {});
    throw Error('offline');
  });
  events.start(async () => { calls.push('unexpected'); });
  events.share();
  events.finish();
  events.finish();
  events.share();
  assert.deepEqual(calls, []);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(calls, ['open', 'share', 'finish', 'share']);
});
