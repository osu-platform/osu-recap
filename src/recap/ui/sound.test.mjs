import test from 'node:test';
import assert from 'node:assert/strict';
import { motion, particle, warmth, enableSound } from './sound.ts';

function render(id, duration, get = () => ({})) {
  const events = [];
  let last = { id, elapsed: 0, duration, ...get(0) };
  for (let elapsed = 10; elapsed <= duration; elapsed += 10) {
    const frame = { id, duration, elapsed, ...get(elapsed) };
    const pulse = motion(last, frame);
    if (pulse) events.push([elapsed, pulse.material]);
    last = frame;
  }
  return events;
}

test('flight, real minute changes, map pins and no counting during the hold', () => {
  assert.equal(render('opening', 7000, () => ({count: 3})).length, 8);
  assert.equal(render('opening', 7000, () => ({fallback:true})).length, 0);
  assert.equal(render('presence', 5900, () => ({windows: 5})).length, 6);
  assert.equal(render('teachers', 8200, () => ({count: 3})).length, 3);
  const clock = render('campus-time', 14800, t => ({
    total: 16800, value: Math.floor(16800 * Math.min(1, t / 11200)),
  }));
  assert.equal(clock.length, 42);
  assert.deepEqual(clock.at(-1), [11200, 'finish']);
  assert.ok(clock.some(([, kind]) => kind === 'pearl'));
  const pins = render('entrances', 6400, t => ({
    total: 640, value: t / 10, pins: [4440, 4100, 3610].map(start => t >= start ? .4 : .15),
  }));
  assert.deepEqual(pins.map(([ms]) => ms), [3610, 4100, 4440]);
  assert.ok(pins.every(([,kind]) => kind === 'pop'));
  assert.equal(render('entrances', 6400, t => ({total: 640, value: t / 10})).length, 0);
  assert.equal(warmth({month: 6, previous: 0, blend: .5}), .5);
});

test('static frames, seeks and page changes do not retrigger. Replay does', () => {
  const f = { id: 'familiar-gate', elapsed: 3510, duration: 5300 };
  for (const ms of [0, 3510, 3900]) assert.equal(motion({...f, elapsed: ms}, f), undefined);
  assert.equal(motion({...f, elapsed: 3500, id: 'opening'}, f), undefined);
  assert.equal(motion({...f, elapsed: 3500}, f).material, 'reader');
  assert.deepEqual(render('familiar-gate', 5300), [[3510, 'reader']]);
  assert.equal(particle('reader', .5, .5).length, 2472);
  assert.equal(render('quiz', 1600).length, 0);
  assert.deepEqual(render('quiz-answer', 1350).at(-1), [1350, 'finish']);
  assert.equal(render('shortest', 7100).length, 0);
  assert.deepEqual(render('year-pass', 4400, () => ({hero:true, rows:true})).at(-1), [3540,'finish']);
});

test('rounded particles have smooth edges, bounded peaks and no clipping', () => {
  for (const kind of ['wood','pearl','frost','step','finish','bird']) {
    const data = particle(kind, .5, .5);
    assert.equal(data[0], 0);
    assert.ok(Math.abs(data.at(-1)) < .00001);
    assert.ok(Math.max(...data) < .16);
    assert.ok(Math.max(...data) > .005);
    assert.ok(Math.max(...data.slice(0, 48)) < .012);
  }
});

test('first gesture retries blocked audio, mute removes retries through replay and navigation', () => {
  const listeners = new Map();
  const root = {
    addEventListener: (key, fn) => listeners.set(key, fn),
    removeEventListener: key => listeners.delete(key),
  };
  let attempts = 0, disposed = 0;
  const audio = { current: {
    context: {state: 'suspended', resume: async () => { attempts++; }},
    dispose: () => disposed++,
  }};
  const disable = enableSound(root, audio);
  assert.equal(attempts, 1);
  listeners.get('keydown')({isTrusted: false});
  assert.equal(attempts, 1);
  listeners.get('pointerup')({isTrusted: true});
  assert.equal(attempts, 2);
  audio.current.context.state = 'running';
  listeners.get('click')({isTrusted: true});
  disable();
  assert.equal(listeners.size, 0);
  assert.equal(attempts, 2);
  assert.equal(disposed, 1);
  assert.equal(audio.current, null);
});
