import type { CheerioAPI, Cheerio } from 'cheerio';
import type { Element } from 'domhandler';
import type { Code, Segment, Point, Mark } from './types.ts';
import { clock, length, stamp, clip, total, type Span } from './time.ts';
export type Cell = Cheerio<Element>;
export const clean = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trim();
export const norm = (s: string) => clean(s).toLowerCase();
export type RefKey = (type: string, ...fields: unknown[]) => string;
export type Warn = (code: Code, row?: number) => void;

// Cells point to their origin. Never inherit values by row width.
export function grid($: CheerioAPI, table: Cell, warn: Warn) {
  const rows: { el: Cell; cells: Cell[]; index: number }[] = [];
  let index = 0;
  table.children('thead,tbody,tfoot').each((_, section) => {
    const body = $(section).children('tr').toArray();
    const matrix: Cell[][] = body.map(() => []);
    let blocked = false;
    for (const [i, node] of body.entries()) {
      const el = $(node),
        cells = matrix[i];
      index++;
      if (el.is('.sem_separator,.sem_sum') || el.children('.group_name').length) blocked = false;
      if (blocked) continue;
      let x = 0;
      for (const td of el.children('td,th').toArray()) {
        const c = $(td),
          w = Number(c.attr('colspan') ?? 1),
          h0 = Number(c.attr('rowspan') ?? 1),
          h = h0 === 0 ? body.length - i : h0;
        while (cells[x]) x++;
        if (
          !Number.isInteger(w) ||
          !Number.isInteger(h) ||
          w < 1 ||
          h < 1 ||
          x + w > 128 ||
          i + h > body.length
        ) {
          blocked = true;
          break;
        }
        for (let y = i; y < i + h; y++)
          for (let j = x; j < x + w; j++) {
            if (matrix[y][j]) blocked = true;
            matrix[y][j] = c;
          }
        x += w;
      }
      if (blocked || Object.keys(cells).length !== cells.length) {
        warn('badSpan', index);
        blocked = true;
        continue;
      }
      if (cells.length) rows.push({ el, cells, index });
    }
  });
  return rows;
}
export function mark(text: string, title = ''): Mark {
  function one(raw: string): Mark {
    const s = norm(raw);
    if (['', '-', '—', '–'].includes(s)) return { type: 'blank' };
    if (['з', 'зачтено'].includes(s)) return { type: 'binary', pass: true };
    if (['н/з', 'не зачтено', 'незачтено'].includes(s)) return { type: 'binary', pass: false };
    if (['неявка', 'не явился', 'не явилась'].includes(s)) return { type: 'absent' };
    if (['н/а', 'не аттестован', 'не аттестована'].includes(s)) return { type: 'unassessed' };
    if (['н/и', 'не изучал', 'не изучала', 'не применимо'].includes(s)) return { type: 'na' };
    const i = ['неудовлетворительно', 'удовлетворительно', 'хорошо', 'отлично'].indexOf(s);
    if (i >= 0 || /^[2-5]$/.test(s))
      return { type: 'five', value: (i >= 0 ? i + 2 : +s) as 2 | 3 | 4 | 5 };
    return { type: 'unknown' };
  }
  const a = one(text),
    b = one(title);
  if (!clean(text)) return b;
  return !clean(title) || JSON.stringify(a) === JSON.stringify(b) ? a : { type: 'conflict' };
}
const meanings = {
  'p-g': 'campus',
  'p-lb2': 'housing',
  'p-r': 'other',
  'p-lb3': 'housingOrder',
  'p-or': 'campusOrder',
  'p-gr': 'none',
} as const;
const labels = {
  'p-g': /учебн|корпусе занятия|в корпусе|присутствие на занят/,
  'p-lb2': /общежит/,
  'p-r': /другом|других/,
  'p-lb3': /наруш.*общежит/,
  'p-or': /наруш.*корпус/,
  'p-gr': /нет|отсутств/,
};
// Check only a labelled legend, never infer semantics from a title containing times.
export function legend($: CheerioAPI, lesson: boolean) {
  const valid = new Set<string>();
  for (const css of Object.keys(labels) as (keyof typeof labels)[]) {
    const markers = $(
      '.legend .' + css + ', [class*="legend"] .' + css + ', [data-legend] .' + css,
    );
    if (!markers.length) continue;
    const texts = markers
      .toArray()
      .map((el) =>
        norm(
          $(el).attr('title') ||
            $(el).text().trim() ||
            $(el).parent('td').next('td').text() ||
            $(el).parent().text(),
        ),
      );
    if (
      texts.every(
        (t) =>
          labels[css].test(t) &&
          (!['p-g', 'p-lb2'].includes(css) || !/наруш|другом|отсутств|нет отмет/.test(t)) &&
          (css !== 'p-g' || !lesson || /заняти|нужном/.test(t)),
      )
    )
      valid.add(css);
  }
  return valid;
}
export function scale(
  $: CheerioAPI,
  container: Cell,
  day: string,
  lesson: boolean,
  valid: Set<string>,
  key: RefKey,
) {
  const out: Segment[] = [];
  const point = (s?: string): Point | null => {
    if (!s) return null;
    const [b, g] = norm(s).split(':').map(clean);
    return { building: b ? key('building', b) : null, gate: b && g ? key('gate', b, g) : null };
  };
  container.children('div,span').each((_, el) => {
    const piece = $(el);
    const classes = (Object.keys(meanings) as (keyof typeof meanings)[]).filter((k) =>
      piece.hasClass(k),
    );
    const css = classes.length === 1 ? classes[0] : 'unknown';
    const meaning =
      css === 'unknown' || !valid.has(css)
        ? 'unknown'
        : lesson && css === 'p-g'
          ? 'target'
          : meanings[css];
    const issues: Code[] = [];
    if (meaning === 'unknown') issues.push('legend');
    if (css === 'p-or' || css === 'p-lb3') issues.push('order');
    const text = norm(piece.attr('title') ?? '').replace(/[–—]/g, '-');
    const m =
      /^(?:(\d{1,2}:\d\d(?::\d\d)?)(?: \(([^()]*)\))?)?\s*(-|до)\s*(\d{1,2}:\d\d(?::\d\d)?)?(?: \(([^()]*)\))?(?: прод\.?\s*(\d+:\d\d(?::\d\d)?))?$/.exec(
        text,
      );
    // The grey background covers the start of the scale, not a physical entry.
    const empty = meaning === 'none' && text === 'нет проходов';
    const initial = meaning === 'none' && m?.[3] === '-' && !m[1] && !!m[4];
    const start = empty || initial ? clock(day, '00:00:00') : m?.[1] ? clock(day, m[1]) : null;
    const end = empty ? clock(day, '24:00:00', true) : m?.[4] ? clock(day, m[4], true) : null;
    const left = point(m?.[2]),
      right = point(m?.[5]),
      reported = m?.[6] ? length(m[6]) : null;
    if (
      !start ||
      !end ||
      (m?.[3] === 'до' && meaning !== 'none') ||
      (!lesson && meaning === 'campus' && (!left || !right))
    )
      issues.push('open');
    if (start && end) {
      const duration = stamp(end.at) - stamp(start.at);
      const tolerance = [start, end, reported].filter((t) => t?.precision === 'minute').length * 59;
      if (
        duration <= 0 ||
        (m?.[6] && !reported) ||
        (reported && Math.abs(duration - reported.seconds) > tolerance)
      )
        issues.push('duration');
    }
    out.push({
      css,
      meaning,
      start,
      end,
      left,
      right,
      reported,
      boundary: left ? (right ? 'both' : 'leftOnly') : right ? 'rightOnly' : 'neither',
      issues,
    });
  });
  return out;
}
export function inspect(segments: Segment[], a: number, b: number) {
  const groups = new Map<string, Span[]>(),
    issues = new Set<Code>();
  for (const s of segments) {
    if (
      (s.start && stamp(s.start.at) >= b) ||
      (s.end && stamp(s.end.at) <= a && (!s.start || stamp(s.start.at) < stamp(s.end.at)))
    )
      continue;
    for (const i of s.issues) issues.add(i);
    if (!s.start || !s.end || s.issues.length) continue;
    const spans = groups.get(s.meaning) ?? [];
    spans.push([stamp(s.start.at), stamp(s.end.at)]);
    groups.set(s.meaning, spans);
  }
  const all = clip([...groups.values()].flat(), a, b);
  if (total(all) < b - a) issues.add('gap');
  if ([...groups.values()].reduce((sum, g) => sum + total(clip(g, a, b)), 0) > total(all))
    issues.add('conflict');
  return { issues: [...issues], spans: (k: Segment['meaning']) => clip(groups.get(k) ?? [], a, b) };
}
