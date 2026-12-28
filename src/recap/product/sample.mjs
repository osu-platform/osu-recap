import { days, stamp, iso } from '../core/time.ts';

export const scope = { profile: 'fixture', program: 'p', group: 'g' };
const period = {
  bounds: { from: '2026-01-01', until: '2027-01-01' },
  mode: 'calendar',
  campaign: '2026',
  terms: [],
  calendar: 'official',
  cutoff: '2026-12-26T12:00:00',
  zone: 'Asia/Yekaterinburg',
};
const clock = (t) => ({ at: iso(t), precision: 'minute' });
export function sample() {
  const facts = [],
    all = days({ from: period.bounds.from, until: '2026-12-27' });
  const add = (kind, data) =>
    facts.push({
      kind,
      key: String(facts.length),
      identity: 'stable',
      issues: [],
      parts: ['scud'],
      ...data,
    });
  add('membership', {
    ...scope,
    from: period.bounds.from,
    until: null,
    active: 'yes',
    certainty: 'confirmed',
    evidence: [],
  });
  const winner = '2026-10-14';
  const selected = [
    winner,
    ...all
      .filter((d) => new Date(d).getUTCDay() === 3 && d !== winner)
      .slice(0, 24),
    ...all.filter((d) => new Date(d).getUTCDay() !== 3).slice(0, 95),
  ];
  selected[selected.indexOf('2026-01-06')] = '2026-09-01';
  let entries = 0;
  for (const [i, day] of selected.entries()) {
    add('day', {
      day,
      closed: true,
      scale: 'usable',
      segments: [],
      legend: 'l',
    });
    const start = stamp(day) + (i < 72 ? 8 : 11) * 3600 + 600;
    const hours = i === 0 ? 10 : i <= 6 ? 6 : i >= 25 && i < 36 ? 4 : 5;
    const visit = (a, b) => {
      const gate = entries++ < 86 ? 'gate-key' : 'other';
      add('edge', {
        direction: 'in',
        time: clock(a),
        point: { gate, building: 'b' },
        location: { building: '3', gate: gate === 'gate-key' ? '2' : '1' },
        origins: [],
      });
      add('edge', {
        direction: 'out',
        time: clock(b),
        point: { gate: 'other', building: 'b' },
        origins: [],
      });
      add('visit', { start: clock(a), end: clock(b), edges: [], origins: [] });
    };
    if (i < 28) {
      const half = hours * 1800 - (i === 0 ? 1800 : 0);
      visit(start, start + half);
      visit(start + half + 2400, start + hours * 3600 + 2400);
    } else visit(start, start + hours * 3600);
  }
  const free = new Set([25, 26, 27, 36, 37].map((i) => selected[i]));
  const visits = facts.filter((f) => f.kind === 'visit');
  for (const [index, v] of visits.entries()) {
    const day = v.start.at.slice(0, 10);
    if (free.has(day)) continue;
    const i = selected.indexOf(day);
    const start = stamp(v.start.at) + (i >= 38 && i < 80 ? 3600 : 0);
    const end = stamp(v.end.at) - (i >= 56 ? 3600 : 0);
    const lesson = (a, b) => {
      const slot = iso(a);
      add('lesson', {
        slot,
        group: 'g',
        program: 'p',
        origin: 'schedule',
        subject: 'subject' + (index % 9),
        format: 'lecture',
        room: 'room',
        subgroup: null,
        teachers: ['t' + (index % 12)],
        common: 'yes',
        state: 'planned',
        start: clock(a),
        end: clock(b),
        modality: 'onsite',
        gates: 'unknown',
        parts: ['schedule'],
      });
    };
    const block = (a, b) => {
      const count = Math.ceil((b - a) / 5400);
      for (let j = 0; j < count; j++)
        lesson(a + (j * (b - a)) / count, a + ((j + 1) * (b - a)) / count);
    };
    if (i >= 64) {
      block(start, start + 3600);
      block(start + 7200, end);
    } else block(start, end);
  }
  const part = {
    request: { source: 'scud', part: 'scud' },
    accepted: [period.bounds],
    issues: [],
    status: 'complete',
    received: period.cutoff,
  };
  return {
    scope,
    period,
    parts: [
      part,
      { ...part, request: { source: 'schedule', part: 'schedule' } },
    ],
    staleParts: [],
    facts,
    method: '1',
    schema: '1',
    selections: [],
  };
}
