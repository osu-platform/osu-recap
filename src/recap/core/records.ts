import type { CheerioAPI } from 'cheerio';
import { norm, grid, type RefKey, type Warn } from './html.ts';
import type { Request, Coverage, Of, Dating } from './types.ts';
import type { Push } from './parse.ts';
import { date, next } from './time.ts';

function dating(text: string, paper: boolean): Dating {
  const dates = (text.match(/\d\d\.\d\d\.\d{4}/g) ?? []).map(date);
  const [a, b] = dates;
  if (a && dates.length === 1) return { type: 'day', day: a };
  if (a && b && b >= a && dates.length === 2) {
    if (/или|\?/.test(text)) return { type: 'uncertain', possible: { from: a, until: next(b) } };
    if (/[-–—]| по /.test(text)) return { type: 'event', start: a, last: b };
  }
  if (paper && /^\d{4}$/.test(text)) return { type: 'year', year: +text };
  return { type: 'unknown' };
}
export function lists($: CheerioAPI, r: Request, key: RefKey, push: Push, warn: Warn, c: Coverage) {
  const { source, program } = r;
  if (source === 'dialogs') {
    // Never execute script text or inspect message bodies.
    for (const el of $('script').toArray()) {
      const m = /^\s*window\.lk_messenger\.dialogs\s*=\s*(\{[\s\S]*\})\s*;?\s*$/.exec($(el).text());
      if (!m) continue;
      try {
        const obj = JSON.parse(m[1]);
        if (
          !Array.isArray(obj.data) ||
          obj.data.some((d: Record<string, unknown>) => !Array.isArray(d?.comp_types))
        )
          continue;
        const more = obj.is_more_available;
        if (more !== false) {
          warn('pagination');
          c.list = more ? 'more' : 'unknown';
        }
        const ids = new Set<string>();
        for (const d of obj.data)
          if (
            d.comp_types.some(
              (t: { comp_type_name: string }) => norm(t.comp_type_name) === 'преподаватель',
            )
          ) {
            if (d.id == null) {
              warn('ambiguous');
              continue;
            }
            ids.add(String(d.id));
          }
        c.read = obj.data.length;
        push({
          kind: 'dialogs',
          teacherCount: ids.size,
          unread: Number.isInteger(obj.unread_message_count) ? obj.unread_message_count : null,
          more: more === true ? 'yes' : more === false ? 'no' : 'unknown',
        });
        return true;
      } catch {
        continue;
      }
    }
    return false;
  }
  const selector = (
    {
      study: '.HistoryStudyTable',
      statements: '.list_statements,#list_statements',
      educ: 'table',
      portfolio: 'table',
      loans: '.lib_pending',
      holdings: '.lib_holdings',
    } as Record<string, string>
  )[source];
  if (!selector) return false;
  let matched = false;
  const coursesSeen = new Map<string, number | null>();
  const syllabi = new Map<string, string[]>();
  if (source === 'educ')
    $('table').each((_, e) => {
      const t = $(e);
      if (!/год разработки/.test(norm(t.find('th').text())) || !t.find('th').length) return;
      t.children('tbody')
        .children('tr')
        .each((_, tr) => {
          const td = $(tr).children('td');
          const name = norm(td.eq(0).text()),
            year = norm(td.eq(2).text());
          if (td.length !== 4 || !name || !/^\d{4}$/.test(year) || !td.eq(3).find('a').length)
            return;
          syllabi.set(name, [
            ...new Set([...(syllabi.get(name) ?? []), key('syllabus', name, year)]),
          ]);
        });
    });
  $(selector)
    .filter('table')
    .each((_, el) => {
      const table = $(el) as import('./html.ts').Cell;
      let headers: string[] = [];
      const packed =
        source === 'portfolio' &&
        table.hasClass('conference') &&
        table.find('tr.version').length > 0;
      const matrix = source === 'educ' && table.closest('.competence').length > 0;
      if (source === 'educ' && !matrix && !table.is('.educproc_tab[data-plan]')) return;
      if (matrix && !table.attr('data-plan')) warn('unknownTerm');
      const title = packed
        ? norm(
            table
              .find('tr.version')
              .first()
              .find('td.align_left b')
              .toArray()
              .map((b) => $(b).text())
              .join(' '),
          )
        : table.hasClass('conference') && /точка контроля/.test(norm(table.find('th').text()))
          ? 'студенческие работы'
          : norm(
              table.attr('data-category') ||
                table.find('caption').text() ||
                table.prevAll('h2,h3,h4').first().text(),
            );
      const category = /конференц|доклад/.test(title)
        ? 'talk'
        : /публикац|стать|год издания/.test(title)
          ? 'paper'
          : /участи/.test(title)
            ? 'participation'
            : /интеллект|дата регистрации/.test(title)
              ? 'ip'
              : /благодар|дата вручения/.test(title)
                ? 'thanks'
                : /спорт/.test(title)
                  ? 'sport'
                  : /студенческ.*работ/.test(title)
                    ? 'work'
                    : null;
      if (source === 'portfolio' && !category) return;
      for (const { el: row, cells, index } of grid($, table, warn)) {
        if (row.is('.conf_separator') || (new Set(cells).size === 1 && category === 'work'))
          continue;
        if (packed && !row.children('th').length && !row.is('.version.last_version')) continue;
        if (matrix && new Set(cells).size === 1) continue;
        const vals = cells.map((v) => norm(v.text()));
        if (row.children('th').length) {
          headers = vals;
          continue;
        }
        if (packed) {
          // Only labelled metadata in the current version. Never inspect file links or authors.
          const details = row.children('td.align_left');
          const entries = new Map<string, string>();
          details.find('b').each((_, el) => {
            const name = norm($(el).text()).replace(/:$/, '');
            if (/автор|аннотац|руководител|правообладател/.test(name)) return;
            const value = el.next?.type === 'text' ? norm(el.next.data) : '';
            if (value) entries.set(name, value);
          });
          const status = row.find('.status_icon').first();
          const state = ['accepted', 'declined', 'waiting', 'in_draft'].filter((k) =>
            status.hasClass(k),
          );
          entries.set('статус', state.length === 1 ? state[0] : '');
          entries.set(
            'видимость',
            row.is('.public') === row.is('.private')
              ? ''
              : row.is('.public')
                ? 'public'
                : 'private',
          );
          const sphere = row.find('td.align_left').first().prev('td:not(.status_td)');
          if (sphere.length) entries.set('сфера', norm(sphere.text()));
          headers = [...entries.keys()];
          vals.splice(0, vals.length, ...entries.values());
        }
        if (!headers.length || (!packed && headers.length !== cells.length)) {
          warn('schema', index);
          c.rejected++;
          continue;
        }
        const get = (re: RegExp) => vals[headers.findIndex((h) => re.test(h))] ?? '';
        const ref = (type: string, s: string) => (s ? key(type, s) : null);
        const id = row.attr('data-id');
        const term = get(/семестр/) || null,
          subject = matrix ? vals[1] : get(/дисциплин/),
          group = get(/групп/) || r.group;
        matched = true;
        c.read++;
        if (source === 'study') {
          const actionText = get(/формулиров|содержание|событие|приказ(?!а)/);
          const action = /восстанов/.test(actionText)
            ? 'restore'
            : /отчисл/.test(actionText)
              ? 'leave'
              : /академическ.*отпуск/.test(actionText)
                ? 'suspend'
                : /перев.*групп/.test(actionText)
                  ? 'move'
                  : /зачисл/.test(actionText)
                    ? 'admit'
                    : 'other';
          const effective = date(
            get(/действия|вступлен/) ||
              actionText.match(/(?:^|\s)с\s+(\d\d\.\d\d\.\d{4})/)?.[1] ||
              '',
          );
          if (action !== 'other' && !effective) warn('unknownGroup', index);
          push(
            {
              kind: 'order',
              program,
              group: get(/групп/) || null,
              signed: date(get(/^дата( приказа)?$/)),
              action,
              effective,
              previous: null,
            },
            id ? key('order', id) : undefined,
          );
        } else if (source === 'statements') {
          const filed = date(get(/дата.*подач|^дата$/)),
            registration = id || get(/номер|№/);
          if (!filed) warn('undated', index);
          if (!registration) {
            warn('ambiguous', index);
            continue;
          }
          push(
            {
              kind: 'statement',
              filed,
              executed: date(get(/дата.*исполн/)),
              category: ref('type', get(/тип|вид/)),
              status: row.find('.status-circle_executed').length
                ? 'executed'
                : get(/статус|состояние/) || null,
            },
            key('statement', registration),
          );
        } else if (source === 'educ') {
          const plan = ref('plan', table.attr('data-plan') ?? (matrix ? 'current:' + r.part : ''));
          if (!plan || !subject || !term) {
            warn('unknownTerm', index);
            continue;
          }
          const course = key('course', plan, term, subject);
          const credits = get(/зач.*ед|з\.е\./);
          const parsedCredits = /^\d+([.,]\d+)?$/.test(credits)
            ? Number(credits.replace(',', '.'))
            : null;
          if (!coursesSeen.has(course) || coursesSeen.get(course) !== parsedCredits) {
            push(
              {
                kind: 'course',
                program,
                group,
                plan,
                subject,
                term,
                credits: /^\d+([.,]\d+)?$/.test(credits) ? Number(credits.replace(',', '.')) : null,
                hours: null,
                syllabi: syllabi.get(subject) ?? [],
              },
              course,
            );
            coursesSeen.set(course, parsedCredits);
          }
          const competency = matrix ? vals[0] : get(/компетенц/);
          if (competency)
            push({
              kind: 'link',
              group,
              program,
              term,
              course,
              competency: key('competency', competency),
              stage: get(/этап/) || null,
              control: get(/контрол/) || null,
              result: null,
            });
        } else if (source === 'portfolio' && category) {
          if (category === 'work') {
            const point = get(/точка|контрол/);
            if (point && subject && term)
              push({ kind: 'work', program, group, term, subject, point: key('work', point) });
            else warn('ambiguous', index);
            continue;
          }
          const when = get(
            /дата (регистрации|вручения|присвоения|мероприятия|проведения)|место и время|^дата$|^год( издания)?$/,
          );
          const at = dating(when, category === 'paper');
          const status = get(/^статус( проверки)?$/),
            view = get(/видимость|публичность|на сайт/);
          const approval: Of<'achievement'>['approval'] =
            /^(утвержден[оа]?|утверждён[оа]?|принято|accepted)$/.test(status)
              ? 'accepted'
              : /отклон|declined/.test(status)
                ? 'declined'
                : /ожид|waiting/.test(status)
                  ? 'waiting'
                  : /чернов|in_draft/.test(status)
                    ? 'draft'
                    : 'unknown';
          const visibility: Of<'achievement'>['visibility'] =
            /^(да|публичн(ое|ая|ый|о)|public)$/.test(view)
              ? 'public'
              : /^(нет|приватн(ое|ая|ый|о)|private)$/.test(view)
                ? 'private'
                : 'unknown';
          const label = get(
            /название|наименование|статья|доклад|разряд|мероприятие|отличие|регистрационный номер|организация|вид спорта/,
          );
          const eventName = get(
            /наименование мероприятия|наименование конференции|^мероприятие$|^конференция$/,
          );
          const event =
            eventName && when ? key('event', eventName, when, get(/организатор/)) : null;
          const nomination = ref('nomination', get(/номинац/));
          const journal = ref('journal', get(/журнал|^издание$/));
          if (!id && (!label || !when)) {
            warn('ambiguous', index);
            continue;
          }
          const aid = id
            ? key(category, id)
            : packed
              ? key(
                  category,
                  label,
                  when,
                  event,
                  nomination,
                  journal,
                  get(/проект/),
                  get(/организатор/),
                  get(/страниц/),
                  get(/степень участия/),
                )
              : undefined;
          const common = {
            kind: 'achievement' as const,
            date: at,
            approval,
            visibility,
            archived:
              status.includes('архив') || row.hasClass('archive')
                ? ('yes' as const)
                : ('unknown' as const),
            completed: approval === 'accepted' ? ('yes' as const) : ('unknown' as const),
            visibilityProof: visibility === 'public' ? r.part : null,
            fields: get(/сфера/).split(/[,;]/).map(norm).filter(Boolean),
            city: ref(
              'city',
              get(/^город$/) || when.match(/(?:^|,\s*)г\.\s*([а-яё-]+)(?=,|\s+с\s+\d)/)?.[1] || '',
            ),
            level: get(/уровень/) || null,
            project: ref('project', get(/проект/)),
            research: null,
          };
          const issues = at.type === 'unknown' ? ['undated' as const] : [];
          if (approval === 'unknown') warn('missingData', index);
          if (visibility === 'unknown') warn('visibility', index);
          if (category === 'paper') {
            const pages = get(/страниц/).match(/^(\d+)\s*[-–—]\s*(\d+)$/);
            push(
              {
                ...common,
                category,
                paper: key('paper', label, journal, when, get(/том/), get(/номер/), get(/страниц/)),
                journal,
                pages: pages && +pages[2] >= +pages[1] ? +pages[2] - +pages[1] + 1 : null,
                coauthored: 'unknown',
              },
              aid,
              issues,
            );
          } else if (category === 'talk')
            push(
              {
                ...common,
                category,
                conference: event,
                talk: key('talk', get(/доклад/) || label, when),
              },
              aid,
              issues,
            );
          else if (category === 'participation')
            push(
              {
                ...common,
                category,
                event,
                nomination,
                organizer: ref('org', get(/организатор/)),
                role: get(/вид участия/) || null,
                award: get(/степень|награда/) || null,
              },
              aid,
              issues,
            );
          else push({ ...common, category, distinction: ref(category, label) }, aid, issues);
        } else warn('unsupported', index);
      }
    });
  return matched;
}
