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
