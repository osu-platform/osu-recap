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

test('campus time advances uniformly while dates skip the empty summer', () => {
  const snap = sample();
  const pass = seasonPass(snap);
  const at = hours => passFrame(pass, hours * pass.travel / 600);
  assert.equal(at(0).counter, '0 ч 00 мин');
  assert.equal(at(1.5).counter, '1 ч 30 мин');
  assert.equal(at(300).counter, '300 ч 00 мин');
  assert.equal(at(585).name, 'Июнь');
  assert.equal(at(587).name, 'Сентябрь');
  assert.equal(at(591).name, 'Октябрь');
  assert.equal(at(600).counter, pass.duration);
  assert.equal(pass.autumn, 'С сентября — 14 ч 00 мин');
  const gap = 586 * pass.travel / 600;
  const left = passFrame(pass, gap - 1), right = passFrame(pass, gap + 1);
  assert.ok(right.flight > left.flight && right.flight - left.flight < 0.001);
  assert.ok(Math.abs((right.month + right.blend) - (left.month + left.blend)) < 0.05);
  snap.facts.find(f => f.kind === 'membership').from = '2026-09-01';
  const transfer = seasonPass(snap);
  assert.equal(transfer.sequence[0], 0);
  assert.equal(transfer.total, 600 * 3600);
  snap.facts.push({kind: 'order', issues: [], program: 'p', action: 'admit', effective: '2026-09-01'});
  const fall = seasonPass(snap);
  assert.deepEqual(fall.sequence, [8, 9, 10, 11]);
  assert.equal(fall.autumn, '');
  assert.equal(passFrame(fall, fall.travel / 4).counter, '3 ч 30 мин');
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
    assert.equal(passFrame(pass, 0).name, 'Январь');
    const final = passFrame(pass, pass.durationMs);
    assert.equal(final.month, 11);
    assert.equal(final.blend, 1);
    assert.equal(pass.total, 600 * 3600);
  }
});

test('autumn total observes official ranges, program and both semesters', () => {
  const snap = sample();
  const term = (from, until, number) => ({
    kind: 'term', days: {from, until}, program: 'p', term: String(number), number,
    evidence: 'official', issues: [],
  });
  snap.facts.push(term('2026-02-02', '2026-06-30', 2));
  assert.equal(seasonPass(snap).autumn, '');
  snap.facts.push(term('2026-09-02', '2027-01-10', 3));
  assert.equal(seasonPass(snap).autumn, 'Осенний семестр — 10 ч 00 мин');
  snap.facts.at(-1).program = 'another';
  assert.equal(seasonPass(snap).autumn, '');
  snap.facts.splice(-2);
  snap.period = {...snap.period, terms:['3']};
  assert.equal(seasonPass(snap).autumn, '');
  snap.period = {...snap.period, terms:[], mode:'term'};
  assert.equal(seasonPass(snap).autumn, '');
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
