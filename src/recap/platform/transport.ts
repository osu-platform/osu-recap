import { load } from 'cheerio';
import { createParser, quarters, windowOf } from '../core/index.ts';
import type { Request, Delivery, Period, Scope, Parsed, Target, Days } from '../core/types.ts';
import { date, dateOf, stamp, DAY } from '../core/time.ts';
import { norm } from '../core/html.ts';

const endpoint = 'https://www.osu.ru/iss/lks/index.php';
const pages = {
  study: '',
  scud: 'personal',
  attendance: 'attendance',
  loans: 'lib',
  holdings: 'lib',
  progress: 'progress',
  educ: 'educ',
  portfolio: 'portfolio',
  statements: 'docservice',
  schedule: 'main',
} as const;
export type Source = keyof typeof pages;
export type Credentials = { login: string; password: string };
export type Progress = (
  source: Source,
  phase: 'loading' | 'restoring' | 'restoreFailed' | 'retry',
  until?: number,
) => void;
const filters = {
  scud: ['setvisitsparams', 'visits_passdate'],
  attendance: ['setattendanceparams', 'attendance_date'],
  loans: ['setlibpendingparams', 'lib_pending_date'],
} as const;
const format = (d: string) => d.split('-').reverse().join('.');
export const now = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 19);
export class AccessError extends Error {}
export class Limited extends AccessError {
  constructor(publicSource: Source, count: number, until: number, http: number) {
    super('limit');
    this.source = publicSource;
    this.count = count;
    this.until = until;
    this.http = http;
  }
  source: Source;
  count: number;
  until: number;
  http: number;
}
let pauseUntil = 0;
export function cooldown() {
  try {
    return Math.max(pauseUntil, Number(localStorage.getItem('osu-recap-pause')) || 0);
  } catch {
    return pauseUntil;
  }
}
export async function digest(value: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function teacherLabel(value: unknown) {
  if (typeof value !== 'string') return;
  const match = /^([а-яёa-z]{2,40}(?:-[а-яёa-z]{2,40})*)\s+([а-яёa-z]+)(?:\.\s*|\s+)([а-яёa-z]+)\.?$/i.exec(value);
  if (!match) return;
  const [, surname, first, middle] = match;
  const family = surname.replace(/(^|-)[а-яёa-z]/gi, s => s.toUpperCase());
  return family + ' ' + first[0].toUpperCase() + '. ' + middle[0].toUpperCase() + '.';
}

// Attach local display labels only after identity resolution, outside the keys.
export async function parsePage(input: Delivery) {
  const keys = new Map<string, string>();
  for (let round = 0; round < 8; round++) {
    const pending = new Map<string, string>();
    const locations = new Map<string, { building: string; gate: string }>();
    const teachers = new Map<string, string>();
    const parsed = createParser((...fields) => {
      const s = JSON.stringify(fields);
      if (!keys.has(s) && !pending.has(s)) pending.set(s, 'pending-' + pending.size);
      const id = keys.get(s) ?? pending.get(s)!;
      if (fields[0] === 'teacher' && keys.has(s)) {
        const label = teacherLabel(fields[2]);
        if (label) teachers.set(id, label);
      }
      if (fields[0] === 'gate' && input.request.source === 'scud') {
        const [, , building, gate] = fields;
        const label = (v: unknown): v is string =>
          typeof v === 'string' && /^[а-яёa-z0-9№ ./_-]{1,48}$/i.test(v);
        if (label(building) && label(gate)) locations.set(id, { building, gate });
      }
      return id;
    })(input);
    if (!pending.size) {
      for (const f of parsed.facts) {
        if (f.kind === 'lesson') {
          for (const id of f.teachers) {
            const label = teachers.get(id);
            if (label) (f.teacherNames ??= {})[id] = label;
          }
        }
        if (f.kind !== 'edge' || !f.point.gate) continue;
        const location = locations.get(f.point.gate);
        if (location) f.location = location;
      }
      return parsed;
    }
    await Promise.all([...pending.keys()].map(async (s) => keys.set(s, await digest(s))));
  }
  throw new AccessError('schema');
}
function throttle(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}
class Temporary extends AccessError {
  until: number;
  constructor(until: number) {
    super('http');
    this.until = until;
  }
}
function retryAt(response: Response) {
  const hint = response.headers.get('Retry-After')?.trim() ?? '';
  const time = /^\d+$/.test(hint) ? Date.now() + Number(hint) * 1000 : Date.parse(hint);
  return Number.isFinite(time) && time > Date.now() ? time : 0;
}
const spacing = 6000;
const maxWait = 30000;
let nextStart = 0;
function pause(until: number) {
  pauseUntil = Math.max(cooldown(), until);
  try {
    localStorage.setItem('osu-recap-pause', String(pauseUntil));
  } catch {}
  return pauseUntil;
}
// Prefer recent uncovered dates. A manual schedule refresh still covers the full range.
function scheduleWindows(ranges: Days[], limit = Infinity) {
  const windows: Days[] = [];
  for (const range of ranges.slice().reverse()) {
    let until = range.until;
    while (until > range.from && windows.length < limit) {
      const start = dateOf(stamp(until) - 14 * DAY);
      const from = start < range.from ? range.from : start;
      windows.push({ from, until });
      until = from;
    }
  }
  return windows.reverse();
}
export class Direct {
  interrupted?: Limited | AccessError;
  #count = 0;
  // Every independent read gets one retry. Only the second retry spends this reserve.
  #extraRetries = 3;
  #first?: { text: string; http: number; received: string };
  #limited(source: Source, response: Response) {
    const until = pause(retryAt(response) || Date.now() + spacing);
    return new Limited(source, this.#count, until, response.status);
  }
  #credentials: Credentials;
  #identity = '';
  #signal: AbortSignal;
  #progress: Progress;
  constructor(credentials: Credentials, signal: AbortSignal, progress: Progress) {
    this.#credentials = { ...credentials };
    this.#signal = signal;
    this.#progress = progress;
  }
  #post(source: Source) {
    return this.#retry(source, () => this.#once(source, {}));
  }
  // Only reads and absolute date assignments. Bound retries across the entire collection.
  async #retry<T>(source: Source, operation: () => Promise<T>, restoring = false): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await operation();
      } catch (e) {
        this.#signal.throwIfAborted();
        const limited = e instanceof Limited;
        if (
          attempt >= 2 || (attempt > 0 && !restoring && !this.#extraRetries) ||
          (restoring && this.interrupted instanceof Limited) ||
          !(
            limited ||
            e instanceof Temporary ||
            (e instanceof AccessError && (e.message === 'network' ||
              (attempt === 0 && ['filter', 'unverified', 'schema'].includes(e.message))))
          )
        )
          throw e;
        const jitter = Math.floor(Math.random() * 600);
        const until = Math.max(
          nextStart + jitter,
          Date.now() + (attempt ? 8000 : 800) + jitter,
          limited || e instanceof Temporary ? e.until : 0,
          cooldown(),
        );
        if (until - Date.now() > maxWait) throw e;
        if (attempt > 0 && !restoring) this.#extraRetries--;
        this.#progress(source, 'retry', until);
        for (let left = until - Date.now(); left > 0; left = until - Date.now())
          await throttle(Math.min(60000, left), this.#signal);
        this.#progress(source, restoring ? 'restoring' : 'loading');
      }
    }
  }
  async #once(source: Source, fields: Record<string, string>, signal = this.#signal, sent?: () => void) {
    if (!Object.hasOwn(pages, source)) throw new AccessError('source');
    const page = pages[source];
    const url = endpoint + (page ? '?page=' + page : '');
    const deadline = Date.now() + maxWait;
    for (;;) {
      if (cooldown() > deadline) throw new Limited(source, this.#count, cooldown(), 0);
      const wait = Math.max(nextStart, cooldown()) - Date.now();
      if (wait <= 0 || wait > maxWait) break;
      await throttle(wait, signal);
    }
    signal.throwIfAborted();
    const until = cooldown();
    if (until > Date.now()) throw new Limited(source, this.#count, until, 0);
    this.#count++;
    nextStart = Date.now() + spacing;
    const { login, password } = this.#credentials;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 30000);
    let response: Response, text: string;
    try {
      sent?.();
      response = await fetch(url, {
        method: 'POST',
        body: new URLSearchParams({ ...fields, login, psw: password, opsw: '' }),
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
      });
      if (response.status === 429 || (response.status >= 500 && retryAt(response)))
        throw this.#limited(source, response);
      if ([408, 500, 502, 503, 504].includes(response.status))
        throw new Temporary(retryAt(response));
      if (!response.ok)
        throw new AccessError(
          ({ 401: 'auth', 403: 'denied', 429: 'limit' } as Record<number, string>)[
            response.status
          ] ?? 'http',
        );
      const utf = /charset=["']?utf-8/i.test(response.headers.get('content-type') ?? '');
      text = new TextDecoder(utf ? 'utf-8' : 'windows-1251').decode(await response.arrayBuffer());
    } catch (e) {
      signal.throwIfAborted();
      throw e instanceof AccessError ? e : new AccessError('network');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
    signal.throwIfAborted();
    const $ = load(text);
    const body = $('body').clone().find('script,style,template').remove().end().text();
    if (/слишком\s+часто\s+пытаетесь/i.test(body)) throw this.#limited(source, response);
    if (($('input[name=psw],input[type=password]').length && $('input[name=login]').length) ||
        /неверн\S*\s+(?:логин|пароль)|неправильн\S*\s+(?:логин|пароль)/i.test(body))
      throw new AccessError('auth');
    if (/доступ запрещен|доступ запрещён|нет прав доступа/i.test(body))
      throw new AccessError('denied');
    if (!text.trim() || /^(bad gateway|gateway timeout|service unavailable)/i.test(body.trim()))
      throw new Temporary(0);
    const name = norm($('.fio a').first().text());
    const group = norm($('.grplist__title').first().text());
    const identity = JSON.stringify([login, name, group]);
    if (
      this.#identity &&
      ((name && name !== JSON.parse(this.#identity)[1]) ||
        (group && group !== JSON.parse(this.#identity)[2]))
    )
      throw new AccessError('accountChanged');
    if (source === 'study' && (!name || !group || !$('.HistoryStudyTable,.maininfo').length)) {
      if (name || group) throw new Temporary(0);
      throw new AccessError('unverified');
    }
    if (
      source === 'study' ||
      (source === 'progress' && name && group && $('.progress_table').length)
    )
      this.#identity = identity;
    return { text, http: response.status, received: now(), group, $, name };
  }
  async #read(source: Source, request: Request, fields: Record<string, string>,
    cached?: { text: string; http: number; received: string }, sent?: () => void) {
    return this.#retry(source, async () => {
      const { text, http, received } = cached ?? await this.#once(source, fields, this.#signal, sent);
      cached = undefined;
      const result = await parsePage({ request, ok: true, text, http, received });
      if (result.coverage.status === 'error' &&
          result.coverage.issues.some(i => ['schema', 'filter', 'wrongPage', 'outside'].includes(i.code)))
        throw new AccessError('schema');
      return result;
    });
  }
  async verify(salt: string, onlyProgress = false) {
    if (onlyProgress) {
      this.#progress('progress', 'loading');
      const { group, text, http, received, name } = await this.#retry('progress', async () => {
        const page = await this.#once('progress', {});
        if (!page.$('.progress_table').length) throw new AccessError('unverified');
        return page;
      });
      this.#first = { text, http, received };
      if (this.#identity)
        return { profile: await digest(salt + this.#identity), group, main: this.#first };
      this.#progress('study', 'loading');
      const profile = await this.#post('study');
      if ((group && group !== profile.group) || (name && name !== profile.name))
        throw new AccessError('accountChanged');
      return {
        profile: await digest(salt + this.#identity),
        group: profile.group,
        main: this.#first,
      };
    }
    this.#progress('study', 'loading');
    const { group, text, http, received } = await this.#post('study');
    return { profile: await digest(salt + this.#identity), group, main: { text, http, received } };
  }
  async collect(
    scope: Scope,
    period: Period,
    sources: Source[],
    main: { text: string; http: number; received: string },
    optional?: { gaps?: Days[] },
  ) {
    const run = crypto.randomUUID(),
      parts: Parsed[] = [];
    const request = (target: Target): Request => ({
      ...scope,
      ...target,
      period,
      run,
      part: crypto.randomUUID(),
      page: null,
      view: null,
    });
    const fail = (r: Request, e: unknown) => {
      this.#signal.throwIfAborted();
      if (!(e instanceof AccessError)) throw e;
      if (e instanceof Limited || e.message === 'denied') this.interrupted = e;
      else if (!['network', 'http', 'filter', 'schema'].includes(e.message)) throw e;
      const p = createParser()({
        ok: false,
        reason: e.message === 'network' ? 'network' : 'http',
        request: r,
        http: null,
        received: now(),
      });
      if (e.message === 'filter' || e.message === 'schema') p.coverage.issues[0].code = e.message;
      parts.push(p);
    };
    for (const source of new Set(sources)) {
      if (this.interrupted) break;
      this.#signal.throwIfAborted();
      if (!Object.hasOwn(pages, source)) throw new AccessError('source');
      this.#progress(source, 'loading');
      if (
        source !== 'scud' &&
        source !== 'loans' &&
        source !== 'attendance' &&
        source !== 'schedule'
      ) {
        const r = request({ source, days: null });
        try {
          const cached = source === 'study' ? main : source === 'progress' ? this.#first : undefined;
          parts.push(await this.#read(source, r, {}, cached));
        } catch (e) {
          fail(r, e);
        }
        continue;
      }
      const schedule = source === 'schedule';
      const [action, prefix] = schedule ? ['settimetableparams', 'start_date'] : filters[source];
      const from = schedule ? prefix : prefix + '_from',
        to = prefix + '_to';
      const fields = (a: string, b: string) =>
        schedule ? { action, [from]: a } : { action, [from]: a, [to]: b };
      const target = (days: Days): Target =>
        source === 'schedule' ? { source, days, start: days.from } : { source, days };
      const range = windowOf(period);
      if (range.from >= range.until) continue;
      const windows = schedule
        ? scheduleWindows(optional?.gaps ?? [range], optional ? 3 : Infinity)
        : quarters(period);
      if (!windows.length) continue;
      const readFilter = ($: ReturnType<typeof load>) => {
        const value = (key: string) => String($('[name="' + key + '"]').first().val() ?? '');
        const a = value(from), b = value(to);
        if (!date(a) || (!schedule && !date(b))) throw new AccessError('filter');
        return fields(a, b);
      };
      const same = (a: Record<string, string>, b: Record<string, string>) =>
        Object.keys(a).every(key => a[key] === b[key]);
      let initial;
      try {
        initial = await this.#retry(source, async () => {
          const page = await this.#once(source, {});
          return { page, original: readFilter(page.$) };
        });
      } catch (e) {
        fail(request(target(range)), e);
        continue;
      }
      const { original, page } = initial;
      const queue = windows.map(days => ({ days, retry: true }));
      let missingVisitWindows = 2;
      let dirty = false;
      let forbidden = false;
      let consecutiveFailures = 0;
      try {
        for (const { days, retry } of queue) {
          const r = request(target(days));
          const desired = fields(format(days.from), format(dateOf(stamp(days.until) - DAY)));
          try {
            this.#progress(source, 'loading');
            // A matching initial response is already the requested window.
            const cached = same(original, desired) ? page : undefined;
            const parsed = await this.#read(source, r, desired, cached, () => { dirty ||= !cached; });
            consecutiveFailures = 0;
            parts.push(parsed);
            const clipped = parsed.coverage.issues.some(i => i.code === 'clipped');
            // Some SCUD responses echo the full filter but omit actual dates.
            // Retry only those holes, once, without re-reading the whole quarter.
            if (retry && (clipped || (source === 'scud' && parsed.coverage.accepted.length))) {
              for (const gap of parsed.remaining.slice(0, 2))
                if ((!schedule || !optional || queue.length < 3) && (gap.from > days.from || gap.until < days.until)) {
                  if (!clipped && !missingVisitWindows) break;
                  if (!clipped) missingVisitWindows--;
                  queue.push({ days: gap, retry: false });
                }
            }
          } catch (e) {
            forbidden = e instanceof AccessError && ['auth', 'accountChanged', 'denied'].includes(e.message);
            fail(r, e);
            if (this.interrupted || ++consecutiveFailures >= 3) break;
          }
        }
      } finally {
        if (dirty && forbidden) this.#progress(source, 'restoreFailed');
        if (dirty && !forbidden) {
          // A timed-out POST may have changed the account. Even on cancellation
          // finish the compensating assignment under the same collection lock.
          this.#progress(source, 'restoring');
          const cleanup = new AbortController();
          try {
            await this.#retry(source, async () => {
              const page = await this.#once(source, original, cleanup.signal);
              if (!same(original, readFilter(page.$))) throw new Temporary(0);
            }, true);
          } catch (e) {
            this.#progress(source, 'restoreFailed');
            if (!this.#signal.aborted) {
              if (e instanceof Limited || (e instanceof AccessError && e.message === 'denied'))
                this.interrupted = e;
              else if (!(e instanceof AccessError) || !['network', 'http', 'filter'].includes(e.message)) throw e;
            }
          }
        }
      }
    }
    return parts;
  }
}
