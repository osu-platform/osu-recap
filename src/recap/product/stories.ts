import type { Snapshot, Result, Period } from '../core/types.ts';
import { calculate, publicCard } from '../core/metrics.ts';
import { enrolled, of } from '../core/snapshot.ts';
import {
  stamp,
  iso,
  clip,
  union,
  total,
  DAY,
  days,
  next,
  windowOf,
  contains,
} from '../core/time.ts';

type Context = {
  firstYear?: boolean;
  termLabel?: string;
  gateLabel?: (key: string) => { building: string; gate: string } | undefined;
  gateName?: (key: string) => string | undefined;
};
type Figure = { key: string; value: number; unit: string; label: string };
export type Page = {
  id: string;
  title: string;
  headline: string;
  caption: string;
  details: Figure[];
  limited: boolean;
  stale: boolean;
  seconds: number | null;
  intervals?: string[][];
  longest?: { date: string; visits: [number, number][]; fullDays: number };
  gate?: { building: string; gate: string; entries: number; count: number };
  buildings?: string[];
  bars?: number[];
};
type Trait = { id: string; name: string; reason: string };
export type Book = {
  period: Period;
  pages: Page[];
  persona: Trait | null;
  awards: Trait[];
  state: 'ready' | 'empty' | 'unavailable';
};
const weekdays = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
];
const genitive = [
  'воскресенья',
  'понедельника',
  'вторника',
  'среды',
  'четверга',
  'пятницы',
  'субботы',
];
const dateLabel = (day: string) =>
  new Intl.DateTimeFormat('ru', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
  }).format(stamp(day) * 1000);
const number = (n: number) =>
  n.toLocaleString('ru', { maximumFractionDigits: 2 });
function duration(n: number) {
  const min = Math.floor(n / 60),
    h = Math.floor(min / 60);
  return (
    [h && h + ' ч', min % 60 && (min % 60) + ' мин', !min && n + ' с']
      .filter(Boolean)
      .join(' ') || '0 мин'
  );
}
const readable = (r?: Result) =>
  r &&
  (r.status === 'complete' || r.status === 'partial') &&
  r.audience === 'personal';
const rich = (r?: Result) =>
  readable(r) && !r!.stale && r!.status === 'complete';

export function visitedBuildings(s: Snapshot, context: Context = {}) {
  const range = windowOf(s.period);
  const history = of(s.facts, 'membership').filter((m) =>
    m.program === s.scope.program && m.certainty === 'confirmed');
  const buildings = new Set<string>();
  for (const e of of(s.facts, 'edge')) {
    if (e.direction !== 'in' || e.time.at >= s.period.cutoff) continue;
    const day = e.time.at.slice(0, 10);
    if (!contains(range, day) || !enrolled(s.facts, day, s.scope.program)) continue;
    if (history.length && !history.some((m) => m.active === 'yes' &&
      (!m.from || m.from <= day) && (!m.until || day < m.until))) continue;
    const label = (e.point.gate && context.gateLabel?.(e.point.gate)?.building) ||
      e.location?.building;
    const id = label?.trim().match(/^(?:корп(?:ус)?\.?\s*)?№?\s*0*([1-9]\d*[а-яa-z]?)$/i)?.[1];
    if (id) buildings.add(id.toUpperCase());
  }
  return [...buildings].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
}

export function openingData(s: Snapshot) {
  return {
    year: Number(s.period.bounds.from.slice(0, 4)),
    visited: visitedBuildings(s).filter((n) => /^\d+$/.test(n)).map(Number),
  };
}

// Keep labels for the current screen in memory. Never send a Page to the share adapter.
export function buildBook(s: Snapshot, context: Context = {}): Book {
  const m = calculate(s),
    p = s.period;
  const n = (k: string) => {
    const v = m[k]?.value;
    return readable(m[k]) && typeof v === 'number' && Number.isFinite(v)
      ? v
      : 0;
  };
  const pages: Page[] = [],
    traits: Trait[] = [];
  const add = (
    id: string,
    title: string,
    headline: string,
    caption: string,
    keys: string[],
    extra: Partial<Page> = {},
  ) => {
    const results = keys.map((k) => m[k]).filter((r) => readable(r));
    const details = results.flatMap((r) =>
      typeof r.value === 'number'
        ? [
            {
              key: r.key,
              value: r.value,
              unit: r.unit,
              label: labels[r.key] || title,
            },
          ]
        : [],
    );
    pages.push({
      id,
      title,
      headline,
      caption,
      details,
      limited: results.some((r) => r.status === 'partial'),
      stale: results.some((r) => r.stale),
      seconds: 8,
      ...extra,
    });
  };
  const single = (
    key: string,
    title: string,
    caption: string,
    minimum = 1,
    related: string[] = [],
  ) => {
    const v = n(key);
    if (v < minimum) return;
    add(key, title, m[key].unit === 'с' ? duration(v) : number(v), caption, [
      key,
      ...related,
    ]);
  };
  const trait = (id: string, name: string, reason: string, keys: string[]) => {
    if (keys.every((k) => rich(m[k]))) traits.push({ id, name, reason });
  };
  const range = windowOf(p);
  const calendar = p.mode === 'calendar';
  const title = calendar
    ? p.bounds.from.slice(0, 4)
    : p.mode === 'term'
      ? context.termLabel || 'Семестр'
      : p.mode === 'academic'
        ? 'Учебный год'
        : 'За время учёбы';
  const start = m['study.start'];
  const debut =
    calendar &&
    (context.firstYear ??
      (rich(m['study.first_year']) && m['study.first_year'].value === true)) &&
    rich(start) &&
    typeof start.value === 'string' &&
    contains(range, start.value);
  add(
    'cover',
    debut ? 'Первые месяцы в ОГУ' : 'Твоя книга ОГУ',
    title,
    '',
    [...(debut ? ['study.start'] : [])],
    { seconds: 5 },
  );
  // A date returned by the archive is not proof of an entry.
  const september = (calendar ? title : range.from.slice(0, 4)) + '-09-01';
  if (contains(range, september)) {
    const first = of(s.facts, 'edge')
      .filter(
        (e) =>
          e.direction === 'in' &&
          e.time.at.startsWith(september.slice(0, 7)) &&
          e.time.at < p.cutoff &&
          contains(range, e.time.at.slice(0, 10)),
      )
      .sort((a, b) => a.time.at.localeCompare(b.time.at))[0];
    if (first) {
      const day = first.time.at.slice(0, 10);
      const rows = new Map(of(s.facts, 'day').map((d) => [d.day, d]));
      const covered = days({ from: september, until: next(day) }).every(
        (date) => {
          const d = rows.get(date);
          return (
            d?.closed &&
            d.scale === (date === day ? 'usable' : 'noMarks') &&
            !d.issues.length &&
            !d.parts.some((k) => s.staleParts.includes(k))
          );
        },
      );
      if (
        covered &&
        enrolled(s.facts, day, s.scope.program) &&
        !first.issues.length
      )
        add(
          'arrival',
          'Первый вход в сентябре',
          dateLabel(day),
          first.time.at.slice(11, 16),
          [],
        );
    }
  }
  single('campus.time', 'В учебных корпусах', '', 1, [
    'campus.days',
    'campus.mean',
    'quality.coverage',
  ]);
  single('campus.days', 'Дней в ОГУ', '', 2, [
    'campus.weekend',
    'campus.return_days',
  ]);
  const daily = m['campus.weekday'];
  let leader = -1;
  if (readable(daily) && Array.isArray(daily.value)) {
    const bars = Array(7).fill(0) as number[];
    for (const row of daily.value)
      if (
        typeof row === 'object' &&
        typeof row.value === 'number' &&
        /^[0-6]$/.test(row.bucket)
      )
        bars[+row.bucket] = row.value;
    const high = Math.max(...bars);
    if (
      bars.filter((t) => t > 0).length >= 2 &&
      bars.filter((t) => t === high).length === 1
    ) {
      leader = bars.indexOf(high);
      add(
        'weekday',
        'Больше всего времени в ОГУ',
        weekdays[leader],
        duration(high) + ' за период',
        ['campus.weekday'],
        { bars: [...bars.slice(1), bars[0]] },
      );
    }
  }
  // Reconstruct the illustration only when the duration agrees with the core.
  const record = n('campus.longest');
  let keeper: Trait | undefined;
  if (record && (m['campus.longest'].base ?? 0) >= 2) {
    const spans = union(
      of(s.facts, 'visit')
        .filter((x) => x.end.at <= p.cutoff)
        .map((x) => [stamp(x.start.at), stamp(x.end.at)]),
    );
    const days = of(s.facts, 'day')
      .filter(
        (d) =>
          d.closed &&
          d.scale === 'usable' &&
          contains(range, d.day) &&
          enrolled(s.facts, d.day, s.scope.program),
      )
      .sort((a, b) => a.day.localeCompare(b.day));
    const winners = days.flatMap(({ day }) => {
      const t = stamp(day),
        intervals = clip(spans, t, Math.min(t + DAY, stamp(p.cutoff)));
      return total(intervals) === record ? [{ day, intervals }] : [];
    });
    const win = winners[0];
    if (win) {
      add(
        'longest',
        'Самый длинный день',
        duration(record),
        dateLabel(win.day) + ' · среди полных дней',
        ['campus.longest'],
        {
          seconds: 11,
          longest: {
            date: win.day,
            fullDays: m['campus.longest'].base!,
            visits: win.intervals.map(([a, b]) => [
              a - stamp(win.day),
              b - stamp(win.day),
            ]),
          },
          intervals: win.intervals.map((pair) =>
            pair.map((t) =>
              t === stamp(win.day) + DAY ? '24:00' : iso(t).slice(11, 16),
            ),
          ),
        },
      );
      if (
        winners.length === 1 &&
        leader === new Date(win.day).getUTCDay() &&
        n('campus.days') >= 10 &&
        rich(daily) &&
        rich(m['campus.longest'])
      )
        keeper = {
          id: 'keeper',
          name: 'Хранитель ' + genitive[leader],
          reason:
            'И самый длинный день, и больше всего часов за период пришлись на один день недели.',
        };
    }
  }
  const early = m['rhythm.before'],
    late = m['rhythm.after'];
  const am = (early?.denominator ?? 0) >= 10 && n('rhythm.before') >= 50;
  // A factual story does not require the threshold used for a persona.
  for (const [result, morning] of [
    [early, true],
    [late, false],
  ] as const) {
    if (!readable(result) || !result.numerator || !result.denominator) continue;
    add(
      morning ? 'rhythm' : 'rhythm.after',
      morning ? 'До девяти утра' : 'Вечера в ОГУ',
      result.numerator + ' из ' + result.denominator,
      morning
        ? 'Столько дней начиналось в ОГУ до 09:00'
        : 'В эти дни последний выход был в 18:00 или позже',
      [result.key],
    );
  }
  single('campus.streak', 'Дней подряд', 'В учебных корпусах', 2);
  single('campus.weekend', 'Субботы и воскресенья в ОГУ', '');
  single('place.buildings', 'Учебных корпусов', '', 2, [
    'place.multi',
    'place.record',
  ]);
  const mapPage = pages.find((page) => page.id === 'place.buildings');
  if (mapPage) mapPage.buildings = visitedBuildings(s, context);
  const entries = n('place.entries');
  if (entries >= 10) {
    const counts = new Map<string, number>();
    const locations = new Map<string, { building: string; gate: string }>();
    for (const e of of(s.facts, 'edge')) {
      if (
        e.direction !== 'in' ||
        !e.point.gate ||
        !contains(range, e.time.at.slice(0, 10)) ||
        e.time.at >= p.cutoff ||
        !enrolled(s.facts, e.time.at.slice(0, 10))
      )
        continue;
      if (e.location) locations.set(e.point.gate, e.location);
      counts.set(e.point.gate, (counts.get(e.point.gate) || 0) + 1);
    }
    const [top, second] = [...counts].sort((a, b) => b[1] - a[1]);
    const point = top && locations.get(top[0]);
    const identify = (value: string, name: string) => {
      const prefix =
        name === 'Корпус' ? /^корп(?:ус)?\.?\s*/i : /^т(?:урникет)?\.?\s*/i;
      const number = value.replace(prefix, '').replace(/^№\s*/, '');
      return /^\d+[а-яa-z]?$/i.test(number)
        ? name + ' № ' + number
        : value.charAt(0).toUpperCase() + value.slice(1);
    };
    const label =
      top &&
      (context.gateLabel?.(top[0]) ??
        (point && {
          building: identify(point.building, 'Корпус'),
          gate: identify(point.gate, 'Турникет'),
        }));
    if (
      top &&
      label &&
      top[1] > (second?.[1] ?? 0) &&
      top[1] >= entries * 0.3 &&
      [...counts.values()].reduce((a, b) => a + b, 0) === entries
    )
      add(
        'gate',
        context.gateName?.(top[0]) || 'Знакомый турникет',
        top[1] + ' из ' + entries,
        label.building + ' · ' + label.gate,
        ['place.entries'],
        {
          gate: {
            ...label,
            count: top[1],
            entries,
          },
        },
      );
  }
  const extra = n('day.extra'),
    joint = m['day.extra']?.base;
  if (extra && joint && extra <= joint)
    add(
      'extra',
      'Вне расписания',
      duration(extra),
      'Из ' + duration(joint) + ' в корпусах за дни с известным расписанием',
      [
        'day.extra',
        'day.before',
        'day.between',
        'day.after',
        'day.free',
        'day.during',
      ],
    );
  const estimated = n('plan.estimated') > 0;
  single(
    'plan.classes',
    'Занятий по расписанию',
    estimated
      ? 'Включая зачёты, экзамены и консультации из расписания. Подгруппы подобраны автоматически.'
      : '',
    1,
    ['plan.days', 'plan.duration', 'plan.max', 'plan.slots', 'plan.estimated'],
  );
  single(
    'plan.windows',
    'Окна между занятиями',
    'Перерывы от часа в пределах одного дня',
    1,
    ['plan.gap_record'],
  );
  single('plan.one', 'Дней с одной парой', '');
  single(
    'subject.count',
    'Дисциплин в расписании',
    'Лекции и практики одного курса считаются вместе',
    2,
    ['subject.teachers', 'subject.rooms'],
  );
  const coverage = n('quality.minute_coverage'),
    ratio = m['presence.ratio'];
  if (
    readable(ratio) &&
    typeof ratio.value === 'number' &&
    ratio.value >= 0 &&
    ratio.value <= 100 &&
    coverage >= 80 &&
    n('presence.known') >= 3
  )
    add(
      'presence',
      'В нужном корпусе',
      number(Math.floor(ratio.value * 10) / 10) + '%',
      'Доля времени наблюдаемых занятий. Охват по времени назначенных пар — ' +
        number(coverage) +
        '%.' +
        (estimated
          ? ' Отметки в корпусе помогли выбрать подгруппы, поэтому доля может быть завышена.'
          : ''),
      [
        'presence.ratio',
        'presence.known',
        'quality.minute_coverage',
        'presence.expected',
        'presence.time',
      ],
    );
  if (n('grade.posted'))
    single(
      'grade.posted',
      'Выставлено результатов',
      calendar ? 'По датам выставления оценок' : 'По ведомости периода',
      1,
      ['grade.passed', 'grade.mean'],
    );
  if (p.terms.length === 1 && context.termLabel && n('module.best') >= 1)
    add(
      'growth',
      'Лучший рост между модулями',
      '+' + number(n('module.best')),
      context.termLabel + ' · баллы за один предмет',
      ['module.best', 'module.paired'],
    );
  if (n('portfolio.items'))
    single('portfolio.items', 'Достижений в портфолио', '', 1, [
      'portfolio.fields',
      'portfolio.projects',
    ]);
  const researchKeys = ['portfolio.ip', 'portfolio.papers', 'portfolio.talks'];
  for (const key of researchKeys) single(key, labels[key], '');
  const research = researchKeys.find((k) => rich(m[k]) && n(k) > 0);
  single('portfolio.awards', 'Призовых результатов', '');
  single(
    'portfolio.sport',
    'Спортивные достижения',
    'Разряды и звания в портфолио',
  );
  single(
    'portfolio.geo',
    'Города мероприятий',
    'Включая дистанционное участие',
  );
  single('services.requests', 'Обращений в ОГУ', '');
  single('subject.sport', 'Спортивных занятий', 'По расписанию');
  if (pages.length === 1)
    return {
      period: p,
      pages: [],
      awards: [],
      persona: null,
      state: s.parts.some(
        (c) => c.status === 'complete' || c.status === 'empty',
      )
        ? 'empty'
        : 'unavailable',
    };
  if (research)
    trait(
      'research',
      'Автор новой главы',
      labels[research] + ' — ' + n(research),
      [research],
    );
  if (n('portfolio.fields') >= 3)
    trait(
      'many',
      'Мастер разных жанров',
      'Сфер в портфолио — ' + n('portfolio.fields'),
      ['portfolio.fields'],
    );
  if (keeper) traits.push(keeper);
  if (n('place.buildings') >= 5 && n('place.multi') >= 3)
    trait(
      'explorer',
      'Картограф ОГУ',
      'Корпусов с отметками — ' + n('place.buildings'),
      ['place.buildings', 'place.multi'],
    );
  if (n('portfolio.sport'))
    trait(
      'sport',
      'Герой спортивной главы',
      'Есть подтверждённое спортивное достижение',
      ['portfolio.sport'],
    );
  if (p.terms.length === 1 && context.termLabel && n('module.best') >= 1)
    trait(
      'growth',
      'Сюжетный поворот',
      'Рост между модулями на ' +
        n('module.best') +
        ' б. · ' +
        context.termLabel,
      ['module.best'],
    );
  if (n('rhythm.stable') >= 60 && (m['rhythm.stable'].denominator ?? 0) >= 15)
    trait(
      'regular',
      'Хранитель ритма',
      'Часто приходишь в один и тот же получасовой интервал',
      ['rhythm.stable'],
    );
  if (am && n('rhythm.before') >= 70)
    trait(
      'early',
      'Ранняя пташка',
      early.numerator + ' из ' + early.denominator + ' первых входов до 09:00',
      ['rhythm.before'],
    );
  if (n('rhythm.after') >= 50 && (late.denominator ?? 0) >= 10)
    trait(
      'evening',
      'Вечерняя сова',
      late.numerator + ' из ' + late.denominator + ' последних выходов с 18:00',
      ['rhythm.after'],
    );
  if (record >= 28800)
    trait(
      'marathon',
      'Марафонец',
      'За один день в корпусах — ' + duration(record),
      ['campus.longest'],
    );
  if (n('campus.streak') >= 7)
    trait(
      'series',
      'Без пропуска страниц',
      'Дней в корпусах подряд — ' + n('campus.streak'),
      ['campus.streak'],
    );
  const [persona, ...others] = traits,
    awards = others.slice(0, 3);
  if (awards.length)
    add(
      'awards',
      'На полях книги',
      awards.map((x) => x.name).join(' · '),
      'Твои награды',
      [],
    );
  if (persona)
    add('persona', 'Твоя роль в этой книге', persona.name, persona.reason, [], {
      seconds: 10,
    });
  add(
    'final',
    'ОГУ · ' + title,
    'До новой главы',
    'Посмотреть ещё раз или собрать открытку',
    [],
    { seconds: null },
  );
  return { period: p, pages, persona: persona ?? null, awards, state: 'ready' };
}

export function previewCard(
  s: Snapshot,
  keys: string[],
  achievements: string[] = [],
) {
  return publicCard(s, achievements, keys).filter(
    (x) => x.status === 'complete' && !x.stale,
  );
}

const labels: Record<string, string> = {
  'campus.days': 'Дней в корпусах',
  'campus.mean': 'Средний день',
  'quality.coverage': 'Охват дат',
  'campus.weekend': 'Выходные',
  'campus.return_days': 'Дни с возвращениями',
  'place.multi': 'Дней в нескольких корпусах',
  'place.record': 'Максимум корпусов за день',
  'day.before': 'До занятий',
  'day.between': 'Между занятиями',
  'day.after': 'После занятий',
  'day.free': 'В дни без пар',
  'day.during': 'Во время занятий',
  'plan.days': 'Учебных дней',
  'plan.duration': 'Время по плану',
  'plan.max': 'Максимум занятий за день',
  'plan.gap_record': 'Самое длинное окно',
  'subject.teachers': 'Преподаватели',
  'subject.rooms': 'Аудитории',
  'presence.known': 'Наблюдаемые занятия',
  'quality.minute_coverage': 'Охват назначенных пар по времени',
  'plan.slots': 'Интервалов в личном расписании',
  'plan.estimated': 'Учтено автоматически',
  'presence.expected': 'Наблюдаемое время',
  'presence.time': 'В нужном корпусе',
  'grade.passed': 'Положительных результатов',
  'grade.mean': 'Средний балл',
  'module.paired': 'Сопоставимых результатов',
  'portfolio.fields': 'Сферы',
  'portfolio.projects': 'Проекты',
  'portfolio.ip': 'Регистрации результатов интеллектуальной деятельности',
  'portfolio.papers': 'Публикации',
  'portfolio.talks': 'Доклады',
};
