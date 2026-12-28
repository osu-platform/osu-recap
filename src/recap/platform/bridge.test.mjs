import { test } from 'node:test';
import assert from 'node:assert/strict';
import { platform } from './bridge.ts';
import { connect } from './clients.ts';
import { sample } from '../product/sample.mjs';
import { seasonPass, passFrame, totals } from '../opening/seasonPass.js';

test('launch parameters select just the matching SDK', () => {
  assert.equal(platform('?archive&demo', '#section'), 'browser');
  assert.equal(platform('', '#tgWebAppVersion=8.0&tgWebAppPlatform=ios'), 'telegram');
  assert.equal(platform('?WebAppData=test', ''), 'max');
  assert.equal(platform('?WebAppData=test', '#tgWebAppData=test'), 'telegram');
});
test('native sharing uses the public link and handles rejected SDK calls', async () => {
  const link = 'https://osu-platform.github.io/osu-recap/';
  const telegram = await connect({
    kind: 'telegram',
    sdk: {
      ready() {},
      expand() {},
      openTelegramLink(url) {
        throw Error(url);
      },
    },
  });
  assert.equal(await telegram.shareLink(link), 'manual');
  const max = await connect({ kind: 'max', sdk: { shareContent: async (params) => params } });
  assert.deepEqual(await max.shareLink(link), { link });
});
test('the campus result only uses available time and finishes at the last frame', () => {
  assert.equal(totals({}), null);
  const pass = seasonPass(sample());
  assert.ok(pass);
  assert.equal(passFrame(pass, 0).end, false);
  assert.equal(passFrame(pass, pass.durationMs).reveal, 1);
  assert.equal(passFrame(pass, pass.durationMs).end, true);
});

test('counter follows actual daily visits, pauses for summer and ends with the exact total', () => {
  const snap = sample();
  const pass = seasonPass(snap);
  const at = (month) => passFrame(pass, 520 + month * pass.travel / 12);
  assert.equal(at(0).counter, '0 ч');
  assert.equal(at(6).counter, '586 ч');
  assert.equal(at(7.9).counter, at(6).counter);
  assert.equal(at(8.5).counter, '590 ч');
  assert.equal(at(12).counter, '600 ч');
  assert.equal(at(12).counter, pass.duration);
  snap.facts.find(f => f.kind === 'membership').from = '2026-09-01';
  const transfer = seasonPass(snap);
  assert.equal(transfer.sequence[0], 0);
  assert.equal(transfer.curve.at(-1).at(-1), 600 * 3600);
  snap.facts.push({kind: 'order', issues: [], program: 'p', action: 'admit', effective: '2026-09-01'});
  const fall = seasonPass(snap);
  assert.deepEqual(fall.sequence, [8, 9, 10, 11]);
  assert.equal(passFrame(fall, 520).counter, '0 ч');
  assert.equal(passFrame(fall, 520 + fall.travel / 4).counter, '4 ч');
  assert.equal(passFrame(fall, fall.durationMs).counter, '14 ч');
});

test('missing or uncertain enrollment never freezes the year in December', () => {
  for (const mode of ['missing', 'uncertain', 'transfer']) {
    const snapshot = sample();
    const member = snapshot.facts.find(f => f.kind === 'membership');
    if (mode === 'missing') snapshot.facts = snapshot.facts.filter(f => f !== member);
    if (mode === 'uncertain') member.certainty = 'unknown';
    if (mode === 'transfer') {
      member.from = '2026-09-01';
      snapshot.facts.push({kind:'order', action:'move', effective:member.from, program:'p', issues:[]});
    }
    const pass = seasonPass(snapshot);
    assert.deepEqual(pass.sequence, Array.from({length:12}, (_, i) => i));
    for (const month of [0, 3, 6, 9, 11]) {
      const frame = passFrame(pass, 520 + (month + 0.9) * pass.travel / 12);
      assert.equal(frame.month, month);
      assert.equal(frame.blend, 1);
    }
    assert.equal(pass.curve.at(-1).at(-1), 600 * 3600);
  }
});

test('only mobile Telegram automatically expands and requests native fullscreen', async () => {
  for (const platform of ['android', 'android_x', 'ios', 'tdesktop', 'macos', 'web', undefined]) {
    const calls = [];
    await connect({
      kind: 'telegram',
      sdk: {
        platform, ready() {}, isVersionAtLeast: () => true,
        expand: () => calls.push('expand'),
        requestFullscreen: () => calls.push('fullscreen'),
      },
    });
    assert.deepEqual(calls, ['android', 'android_x', 'ios'].includes(platform)
      ? ['expand', 'fullscreen'] : []);
  }
});
