import { load } from 'cheerio';
import type {
  Delivery,
  Parsed,
  Coverage,
  Fact,
  Of,
  Code,
  Module,
  Tri,
  Days,
  Segment,
} from './types.ts';
import { date, next, length, clock, stamp, days, ranges, contains, DAY, windowOf } from './time.ts';
import { grid, clean, norm, legend, scale, inspect, mark, type Cell, type RefKey } from './html.ts';
import { lists } from './records.ts';

export const schemaVersion = '1';
export const version = '2';
type WithoutMeta<T> = T extends Fact ? Omit<T, 'key' | 'parts' | 'issues' | 'identity'> : never;
export type Push = (data: WithoutMeta<Fact>, id?: string, issues?: Code[]) => void;
export const numberOf = (s: string) =>
  /^\d+(?:[.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : null;
const tri = (s: string): Tri =>
  /^(да|есть|\+)$/.test(s) ? 'yes' : /^(нет|отсутствуют|-)$/.test(s) ? 'no' : 'unknown';
export function createParser(resolve?: RefKey) {
  // Ephemeral dictionary per instance. Supply a profile-local resolver across reloads.
  const dictionary = new Map<string, string>();
  const prefix = globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36);
  const local: RefKey = (type, ...fields) => {
    const signature = JSON.stringify([type, ...fields]);
    if (!dictionary.has(signature)) dictionary.set(signature, prefix + '-' + dictionary.size);
    return dictionary.get(signature)!;
  };
  return function parse(input: Delivery): Parsed {
    const { request: r, received, http } = input,
      { source, part, program } = r;
    const key: RefKey = (k, ...xs) => (resolve ?? local)(k, r.profile, ...xs);
    const facts: Fact[] = [],
      observed = new Set<string>(),
      seen = new Map<string, Fact>();
    const c: Coverage = {
      request: r,
      received,
      http,
      returned: null,
      actualGroup: null,
      observed: null,
      accepted: [],
      missing: r.days ? [r.days] : [],
      list: 'unknown',
      status: 'error',
      issues: [],
      read: 0,
      rejected: 0,
      parser: version,
      schema: schemaVersion,
    };
    const warn = (code: Code, row?: number) => {
      c.issues.push({
        code,
        row: row ?? null,
        fact: null,
        days: null,
        count: 1,
        level: code === 'duplicate' || code === 'incompleteDay' ? 'info' : 'restrict',
      });
    };
    const fail = (code: Code): Parsed => {
      warn(code);
      c.issues.at(-1)!.level = 'reject';
      c.accepted = [];
      c.missing = r.days ? [r.days] : [];
      return { coverage: c, facts: [], remaining: [] };
    };
    if (!input.ok) return fail(input.reason);
    if (http !== null && (http < 200 || http >= 300)) return fail(http === 429 ? 'limit' : 'http');
    const $ = load(input.text);
    const body = norm($('body').clone().find('script,style').remove().end().text());
    if (body.includes('слишком часто пытаетесь')) return fail('limit');
    if ($('input[name=psw],input[type=password]').length && $('input[name=login]').length)
      return fail('auth');
    if (body.includes('страница не найдена')) return fail('wrongPage');
    const push: Push = (data, id, issues = []) => {
      const k = id ?? key(data.kind, data);
      const prior = seen.get(k);
      if (prior) {
        const { key: _, identity, issues: oldIssues, parts, ...old } = prior;
        if (JSON.stringify(old) === JSON.stringify(data)) warn('duplicate');
        else {
          prior.issues.push('conflict');
          warn('conflict');
        }
        return;
      }
      const f: Fact = {
        ...data,
        key: k,
        identity: id ? 'stable' : 'compound',
        parts: [part],
        issues,
      };
      seen.set(k, f);
      facts.push(f);
      for (const i of issues) warn(i);
    };
    const field = (name: string) =>
      String(
        $('[name="' + name + '"]')
          .first()
          .val() ?? '',
      );
    const period = windowOf(r.period);
    let accepted: Days | null = null;
    if (r.days) {
      const prefix =
        source === 'attendance'
          ? 'attendance_date'
          : source === 'scud'
            ? 'visits_passdate'
            : 'lib_pending_date';
      const from = date(field(source === 'schedule' ? 'start_date' : prefix + '_from'));
      const to = date(field(source === 'schedule' ? 'end_date' : prefix + '_to'));
      if (!from || !to || from > to) return fail('filter');
      c.returned = { from, until: next(to) };
      const left = [from, r.days.from, period.from].sort().at(-1)!,
        right = [next(to), r.days.until, period.until].sort()[0];
      if (left >= right) return fail('outside');
      accepted = { from: left, until: right };
      if (left !== r.days.from || right !== r.days.until) warn('clipped');
    }
    const note = (d: string) => {
      observed.add(d);
      return !accepted || contains(accepted, d);
    };
    const more = $('.pagination .next:not(.disabled),a[rel=next],[data-more=true]').length > 0;
    c.list = more ? 'more' : 'complete';
    if (more) warn('pagination');
    const reject = (code: Code, row?: number) => {
      warn(code, row);
      c.rejected++;
    };
    const empty = $('.empty,.no-data,[data-empty]')
      .toArray()
      .some((el) => /нет данных|отсутствуют|нет записей|не найдено/.test(norm($(el).text())));
    const dayNodes = $('.day_graph,.day_graph_last');
    const lesson = source === 'attendance' || source === 'schedule';
    const valid = legend($, lesson);
    const legendKey = valid.size ? key('legend', source, [...valid].sort()) : null;
    if (source === 'scud') {
      if (!dayNodes.length) return fail('schema');
      dayNodes.each((i, el) => {
        c.read++;
        const d = date($(el).find('.date_visit').text());
        if (!d) return reject('badDate', i + 1);
        if (!note(d)) return;
        const segments = scale($, $(el).find('.peaces-container'), d, false, valid, key);
        const closed = next(d) <= r.period.cutoff.slice(0, 10);
        const check = inspect(segments, stamp(d), Math.min(stamp(d) + DAY, stamp(r.period.cutoff)));
        const issues = check.issues;
        if (!closed) issues.push('incompleteDay');
        if (!segments.length) issues.push('missingData');
        const noMarks = segments.length > 0 && segments.every((s) => s.meaning === 'none');
        const state = !segments.length
          ? 'unknown'
          : check.issues.some((x) => x !== 'incompleteDay')
            ? 'partial'
            : noMarks
              ? 'noMarks'
              : 'usable';
        push(
          { kind: 'day', day: d, segments, legend: legendKey, closed, scale: state },
          key('day', d),
          issues,
        );
      });
      const ds = facts.filter((f): f is Of<'day'> => f.kind === 'day');
      if (ds.length && ds.every((d) => d.scale === 'noMarks')) warn('archive');
      for (const d of ds) {
        if (d.issues.includes('conflict')) continue;
        const edges = new Set<string>();
        for (const s of d.segments) {
          if (
            s.meaning !== 'campus' ||
            s.issues.length ||
            !s.start ||
            !s.end ||
            s.end.at > r.period.cutoff
          )
            continue;
          const ids: string[] = [];
          for (const [direction, time, point] of [
            ['in', s.start, s.left],
            ['out', s.end, s.right],
          ] as const) {
            if (!point || time.at >= r.period.cutoff) continue;
            const id = key('edge', direction, time.at, point);
            if (!edges.has(id))
              push({ kind: 'edge', time, direction, point, origins: [d.key] }, id);
            edges.add(id);
            ids.push(id);
          }
          if (s.end.at <= r.period.cutoff)
            push({ kind: 'visit', start: s.start, end: s.end, edges: ids, origins: [d.key] });
        }
      }
    } else if (lesson || source === 'progress') {
      const selector =
        source === 'attendance'
          ? '.attendance_table'
          : source === 'schedule'
            ? '.timetable,.schedule_table'
            : '.progress_table';
      const tables = $(selector);
      if (
        !tables.length &&
        (!empty ||
          !$('body')
            .text()
            .toLowerCase()
            .includes(source === 'progress' ? 'успеваемость' : 'заняти'))
      )
        return fail('schema');
      tables.each((_, el) => {
        const table = $(el);
        let group =
          norm(
            table.attr('data-group') ||
              table
                .find('caption')
                .text()
                .match(/групп[аы: ]+\s*([^\s,]+)/iu)?.[1] ||
              $('.grplist__title').first().text(),
          ) || null;
        if (lesson) {
          c.actualGroup = group;
          if (!group) warn('unknownGroup');
          if (r.group && group !== norm(r.group)) {
            warn('groupMismatch');
            return;
          }
        }
        let term: string | null = null;
        const countedSkips = new Set<Cell>();
        const headings = table
          .children('thead,tbody')
          .children('tr')
          .filter((_, tr) => $(tr).children('th').length === 10)
          .first()
          .children('th')
          .toArray()
          .map((th) => norm($(th).text()));
        if (
          headings.length &&
          ((lesson &&
            (!/дат/.test(headings[0]) ||
              !/врем/.test(headings[2]) ||
              !/дисциплин|предмет/.test(headings[3]) ||
              !/турникет/.test(headings[6]))) ||
            (!lesson &&
              (!/семестр/.test(headings[0]) ||
                !/дат/.test(headings[8]) ||
                !/преподават/.test(headings[9]))))
        ) {
          reject('schema');
          return;
        }
        for (const { el: row, cells, index } of grid($, table, warn)) {
          const vals = cells.map((v) => clean(v.text()));
          if (row.children('.group_name').length) {
            group = norm(
              row
                .children('.group_name')
                .text()
                .replace(/^группа\s*:?\s*/i, ''),
            );
            term = null;
            continue;
          }
          if (row.hasClass('sem_sum') && !lesson) {
            const avg = (i: number) =>
              cells[i] && cells[i].attr('colspan') === undefined ? numberOf(vals[i]) : null;
            push({ kind: 'summary', program, group, term, m1: avg(3), m2: avg(5), final: avg(7) });
            continue;
          }
          if (
            row.is('.sem_separator') ||
            row.children('th').length ||
            /^(итого|дата|семестр)(?:\s|$)/i.test(vals[0]) ||
            (new Set(cells).size === 1 && /^итого/i.test(vals[0]))
          )
            continue;
          c.read++;
          if (
            cells.length !== (source === 'schedule' ? 7 : 10) ||
            new Set(cells).size !== cells.length
          ) {
            reject('badSpan', index);
            continue;
          }
          const teacher = (cell: Cell) => {
            const copy = cell.clone();
            copy.find('br').replaceWith(';');
            return clean(copy.text())
              .split(/[;,]/)
              .map(norm)
              .filter((x) => x && !/^[-—–]+$/.test(x))
              .map((t) => key('teacher', t));
          };
          if (lesson) {
            const d = date(vals[0]);
            if (!d) {
              reject('badDate', index);
              continue;
            }
            if (!note(d)) continue;
            const [a, b] = vals[2].split(/\s*[-–—]\s*/);
            const start = clock(d, a),
              end = clock(d, b, true);
            if (!start || !end || start.at >= end.at || !vals[3]) {
              reject('duration', index);
              continue;
            }
            const format =
              norm(vals[3]).match(/\((лк|пз|лб|экз|лекция|практика)\)$/)?.[1] ?? 'other';
            const subject = norm(vals[3]).replace(/\s*\((лк|пз|лб|экз|лекция|практика)\)$/, '');
            const common =
              /^(общая|общий|все|вся группа)$/i.test(vals[4]) || (format === 'лк' && !vals[4]);
            const subgroup = common || /^(|—|-)$/.test(vals[4]) ? null : norm(vals[4]);
            const room = norm(vals[5]) || null;
            const gates = source === 'attendance' ? tri(norm(vals[6])) : 'unknown';
            const segments: Segment[] | null =
              source === 'attendance'
                ? scale(
                    $,
                    cells[8].find('.peaces-container').length
                      ? cells[8].find('.peaces-container')
                      : cells[8],
                    d,
                    true,
                    valid,
                    key,
                  )
                : null;
            const issues: Code[] = [];
            const reported = length(vals[9] ?? '');
            if (segments && gates === 'yes') {
              const check = inspect(segments, stamp(start.at), stamp(end.at));
              issues.push(
                ...check.issues.map((i) => (i === 'conflict' ? ('scaleConflict' as const) : i)),
              );
              if (
                reported &&
                !check.issues.length &&
                Math.abs(
                  reported.seconds - check.spans('target').reduce((n, [x, y]) => n + y - x, 0),
                ) >= (reported.precision === 'minute' ? 60 : 1)
              )
                issues.push('duration');
            }
            push(
              {
                kind: 'lesson',
                program,
                group,
                slot: key('slot', program, group, start.at, end.at),
                origin: source,
                start,
                end,
                subject,
                format,
                pair: numberOf(vals[1]),
                subgroup,
                common: common ? 'yes' : subgroup ? 'no' : 'unknown',
                room,
                building: null,
                teachers: teacher(cells[source === 'attendance' ? 7 : 6]),
                gates,
                segments,
                reported,
                legend: legendKey,
                modality: /онлайн|дистанц/.test(room ?? '')
                  ? 'online'
                  : gates === 'yes'
                    ? 'onsite'
                    : 'unknown',
                state: row.hasClass('cancelled')
                  ? 'cancelled'
                  : source === 'schedule'
                    ? 'planned'
                    : 'unknown',
                replaces: null,
              },
              undefined,
              issues,
            );
          } else {
            const semester = numberOf(vals[0]);
            if (!semester || !vals[1] || !vals[2]) {
              reject('schema', index);
              continue;
            }
            term = table.attr('data-term') ?? String(semester);
            const read = (i: number) =>
              mark(vals[i], cells[i].find('[title]').attr('title') ?? cells[i].attr('title'));
            const mod = (i: number): Module => {
              const cell = cells[i + 1],
                skips = countedSkips.has(cell) ? null : numberOf(vals[i + 1]);
              countedSkips.add(cell);
              return { mark: read(i), skips, skipUnit: 'lk', posted: null };
            };
            const modules: [Module, Module] = [mod(3), mod(5)],
              final = read(7),
              posted = date(vals[8]);
            const issues: Code[] = [];
            if (!posted && final.type !== 'blank') issues.push('undated');
            for (const m of [final, ...modules.map((v) => v.mark)])
              if (m.type === 'conflict' || m.type === 'unknown') issues.push('unknownMark');
            push(
              {
                kind: 'control',
                program,
                group,
                term,
                subject: norm(vals[1]),
                control: norm(vals[2]),
                point: row.attr('data-point') ? key('point', row.attr('data-point')) : null,
                attempt: row.attr('data-attempt') ? key('attempt', row.attr('data-attempt')) : null,
                current: tri(row.attr('data-current') ?? ''),
                required: tri(row.attr('data-required') ?? ''),
                modules,
                final,
                posted,
                teachers: teacher(cells[9]),
              },
              undefined,
              issues,
            );
            if (posted) note(posted);
          }
        }
      });
      if (!c.read && !empty && (!c.issues.length || c.issues.some((i) => i.code === 'schema')))
        return fail('schema');
    } else if (
      !lists($, r, key, push, warn, c) &&
      !(
        empty &&
        (
          {
            portfolio: /портфолио/,
            statements: /заявлен/,
            loans: /выдач/,
            holdings: /на руках/,
          } as Record<string, RegExp>
        )[source]?.test(body)
      )
    )
      return fail('schema');
    const dates = [...observed].sort();
    if (dates.length) c.observed = { from: dates[0], until: next(dates.at(-1)!) };
    if (accepted && r.days) {
      const denied =
        more ||
        c.rejected > 0 ||
        c.issues.some((i) =>
          ['unknownGroup', 'groupMismatch', 'badSpan', 'badDate', 'schema'].includes(i.code),
        );
      const got = new Set(
        denied ? [] : days(accepted).filter((d) => source !== 'scud' || observed.has(d)),
      );
      c.accepted = ranges([...got]);
      c.missing = ranges(days(r.days).filter((d) => !got.has(d)));
      if (c.missing.length) warn('gap');
    }
    c.status = c.issues.some((i) => i.level !== 'info')
      ? facts.length && !c.issues.some((i) => i.code === 'archive')
        ? 'partial'
        : 'unknown'
      : facts.length
        ? 'complete'
        : 'empty';
    return {
      coverage: c,
      facts,
      remaining: c.missing.filter(
        (g) =>
          !c.issues.some((i) =>
            ['groupMismatch', 'unknownGroup', 'badSpan', 'badDate', 'pagination'].includes(i.code),
          ) && !(r.days && r.days.from === g.from && r.days.until === g.until),
      ),
    };
  };
}
export const parse = createParser();
