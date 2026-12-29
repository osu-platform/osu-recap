import { calculate, publicCard, snapshot, windowOf, applyChoices, sourceCoverage, ranges } from '../core/index.ts';
import type { Snapshot, Period, Choice } from '../core/index.ts';
import { Direct, AccessError, now } from './transport.ts';
import { schemaVersion, version as parserVersion } from '../core/parse.ts';
import { days } from '../core/time.ts';
import type { Credentials, Progress, Source } from './transport.ts';
import { setTabAnswers, tabAnswers, validAnswers, type TeacherAnswers } from './teacherAnswers.ts';

export const defaults: Source[] = [
  'study',
  'progress',
  'scud',
  'attendance',
  'portfolio',
  'statements',
  'educ',
];
export const recapSources: Source[] = ['study', 'scud', 'progress', 'attendance', 'schedule'];
export function lessonGaps(data: Snapshot) {
  const scheduled = new Set(
    data.parts.filter(p => p.request.source === 'schedule').flatMap(p => p.accepted.flatMap(days)),
  );
  return ranges(sourceCoverage(data, 'attendance').missing.flatMap(days).filter(d => !scheduled.has(d)));
}
export function year2026(): Period {
  return {
    campaign: '2026',
    mode: 'calendar',
    bounds: { from: '2026-01-01', until: '2027-01-01' },
    zone: 'Asia/Yekaterinburg',
    terms: [],
    calendar: 'unknown',
    cutoff: now(),
  };
}
// The local Node preview creates a new session on each refresh. Keep its
// identity namespace in process memory, still scoped to the verified student.
const previewSalt = typeof window === 'undefined' ? crypto.randomUUID() : undefined;
const ttl = 30 * 86400000;
type RecordData = { salt: string; data: Snapshot; expires: number; teacherAnswers?: TeacherAnswers };
type State = { revision: string; record?: RecordData };
const cleanLegacy = () => {
  if (typeof window === 'undefined') return;
  for (const name of ['osu-recap-auth', 'osu-recap-storage']) window.localStorage.removeItem(name);
};
function transaction(change: (old: State) => State, signal?: AbortSignal): Promise<State> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('osu-recap-local-v1', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('cache');
    open.onerror = () => reject(new AccessError('storage'));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('cache', 'readwrite');
      const store = tx.objectStore('cache');
      const read = store.get('active');
      let state: State, failure: unknown;
      const abort = () => tx.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const close = () => {
        signal?.removeEventListener('abort', abort);
        db.close();
      };
      tx.oncomplete = () => {
        close();
        resolve(state);
      };
      tx.onabort = () => {
        close();
        reject(failure ?? new AccessError('storage'));
      };
      read.onsuccess = () => {
        try {
          signal?.throwIfAborted();
          const old: State = read.result ?? { revision: '' };
          const expired = old.record && !(old.record.expires > Date.now());
          const valid = expired ? { revision: crypto.randomUUID() } : old;
          state = change(valid);
          if (state !== old) store.put(state, 'active');
        } catch (e) {
          failure = e;
          tx.abort();
        }
      };
    };
  });
}
const samePeriod = (a: Period, b: Period) =>
  a.mode === b.mode &&
  a.campaign === b.campaign &&
  a.calendar === b.calendar &&
  a.zone === b.zone &&
  a.bounds.from === b.bounds.from &&
  a.bounds.until === b.bounds.until &&
  JSON.stringify(a.terms) === JSON.stringify(b.terms);
export type Options = {
  sources?: Source[];
  period?: Period;
  save?: boolean;
  progress?: Progress;
  choices?: Choice[];
  reloadPrevious?: boolean;
};
export function outdated(data: Snapshot) {
  return data.parts.some((p) => p.parser !== parserVersion);
}
const successful = (p: Snapshot['parts'][number]) =>
  ['complete', 'empty', 'partial'].includes(p.status);
// A parser upgrade may replace a snapshot only if it preserves previously covered ranges.
function coversPrevious(before: Snapshot, after: Snapshot) {
  return before.parts.filter(successful).every((p) => {
    const updated = after.parts.filter(
      (q) =>
        successful(q) &&
        q.request.source === p.request.source &&
        q.request.group === p.request.group &&
        q.request.view === p.request.view,
    );
    if (!updated.length) return false;
    if (!p.request.days)
      return updated.some((q) => q.status !== 'partial' || p.status === 'partial');
    const covered = new Set(updated.flatMap((q) => q.accepted.flatMap(days)));
    return p.accepted.flatMap(days).every((d) => covered.has(d));
  });
}
export class RecapSession {
  #credentials?: Credentials;
  #current?: RecordData;
  #saved = false;
  #job?: AbortController;
  #bus?: BroadcastChannel;
  #timer?: ReturnType<typeof setTimeout>;
  #clear: () => void;
  #page = () => this.logout(false);
  constructor(onClear = () => {}) {
    this.#clear = onClear;
    if (typeof window !== 'undefined') {
      try {
        cleanLegacy();
      } catch {
        /* Storage may be disabled. */
      }
      window.addEventListener('pagehide', this.#page);
      if (typeof BroadcastChannel !== 'undefined') {
        this.#bus = new BroadcastChannel('osu-recap-v1');
        this.#bus.onmessage = () => this.logout(false);
      }
    }
  }
  get authorized() {
    return !!this.#credentials;
  }
  async hasSaved() {
    // The transaction already removes expired records. Do not start a
    // session or expose a student's identity until they choose to open it.
    const state = await transaction((s) => s);
    return !!state.record;
  }
  get data() {
    if (this.#current && this.#current.expires <= Date.now()) this.logout(false);
    return this.#current?.data;
  }
  #show(record: RecordData) {
    clearTimeout(this.#timer);
    this.#current = record;
    const check = () => {
      const left = record.expires - Date.now();
      if (left <= 0) {
        this.logout(false);
        void transaction((s) => s).catch(() => {});
      } else this.#timer = setTimeout(check, Math.min(left, 86400000));
    };
    check();
  }
  recalculate() {
    const data = this.data;
    if (!data) throw new AccessError('empty');
    return calculate(data);
  }
  choose(choices: Choice[]) {
    const data = this.data;
    if (!data || !this.#current) throw new AccessError('empty');
    const updated = applyChoices(data, choices);
    this.#show({ ...this.#current, data: updated });
    return updated;
  }
  card(achievements: string[], metrics: string[]) {
    const data = this.data;
    if (!data) throw new AccessError('empty');
    return publicCard(data, achievements, metrics).filter(
      (v) => v.status === 'complete' && !v.stale,
    );
  }
  async restore() {
    this.logout(false);
    const job = (this.#job = new AbortController());
    const { record } = await transaction((s) => s, job.signal);
    job.signal.throwIfAborted();
    if (record) {
      if (
        record.data.schema !== schemaVersion ||
        !Array.isArray(record.data.parts) ||
        !Array.isArray(record.data.facts) ||
        !record.data.scope.profile
      )
        throw new AccessError('schema');
      windowOf(record.data.period);
      this.#saved = true;
      this.#show(record);
    }
    return this.data;
  }
  async login(credentials: Credentials, options: Options = {}) {
    const opened = !this.authorized && this.data ? this.#current : undefined;
    this.logout(false);
    if (!credentials.login.trim() || !credentials.password) throw new AccessError('auth');
    return this.#start(
      { login: credentials.login.trim(), password: credentials.password },
      options,
      opened,
    );
  }
  async refresh(options: Options = {}) {
    if (!this.#credentials) throw new AccessError('auth');
    return this.#start(this.#credentials, options);
  }
  async #start(credentials: Credentials, options: Options, opened?: RecordData) {
    this.#job?.abort();
    const job = (this.#job = new AbortController());
    const execute = () => this.#run(credentials, options, job, opened);
    if (typeof navigator === 'undefined' || !navigator.locks) return execute();
    return navigator.locks.request('osu-recap-lk', { ifAvailable: true }, (lock) => {
      job.signal.throwIfAborted();
      if (!lock) throw new AccessError('busy');
      return execute();
    });
  }
  async #run(
    credentials: Credentials,
    options: Options,
    job: AbortController,
    opened?: RecordData,
  ) {
    const { signal } = job;
    const base = opened?.data ?? this.data;
    const period = structuredClone(
      options.period ?? (base ? { ...base.period, cutoff: now() } : year2026()),
    );
    windowOf(period);
    const sources = [...new Set(options.sources ?? defaults)];
    if (!sources.length) throw new AccessError('source');
    let saved = false,
      storageError = false;
    try {
      let state: State | undefined;
      if (options.save) {
        try {
          state = await transaction((s) => s, signal);
        } catch {
          signal.throwIfAborted();
          storageError = true;
        }
      }
      const old = this.#current ?? state?.record ?? opened;
      const previous = old?.data;
      if (previous && !samePeriod(previous.period, period)) throw new AccessError('periodChanged');
      const upgrade = previous && outdated(previous);
      if (upgrade) {
        const prior = [...new Set(previous.parts.filter(successful).map((p) => p.request.source))];
        for (const source of prior) {
          if (source === 'dialogs') throw new AccessError('schema');
          if (!sources.includes(source)) {
            if (!options.reloadPrevious) throw new AccessError('upgrade');
            sources.push(source);
          }
        }
      }
      const salt = old?.salt ?? previewSalt ?? crypto.randomUUID();
      const transport = new Direct(credentials, signal, options.progress ?? (() => {}));
      const { profile, group, main } = await transport.verify(
        salt,
        sources.length === 1 && sources[0] === 'progress',
      );
      signal.throwIfAborted();
      if ([old, state?.record].some((r) => r && r.data.scope.profile !== profile))
        throw new AccessError('accountChanged');
      const scope = { profile, program: null, group };
      const auto = sources.includes('attendance') && sources.includes('schedule') &&
        !(upgrade && previous.parts.some(p => p.request.source === 'schedule' && successful(p)));
      const primary = auto ? sources.filter(s => s !== 'attendance' && s !== 'schedule') : sources;
      const incoming = await transport.collect(scope, period, primary, main);
      if (auto && !transport.interrupted) {
        incoming.push(...await transport.collect(scope, period, ['attendance'], main, {}));
        // The journal already contains the timetable. Fill only missing study dates.
        const gaps = lessonGaps(snapshot(scope, period, incoming, upgrade ? undefined : previous, options.choices));
        if (gaps.length && !transport.interrupted)
          incoming.push(...await transport.collect(scope, period, ['schedule'], main, { gaps }));
      }
      signal.throwIfAborted();
      const data = snapshot(
        scope,
        period,
        incoming,
        upgrade ? undefined : previous,
        options.choices,
      );
      if (upgrade && !coversPrevious(previous, data)) throw new AccessError('upgradeIncomplete');
      const record = { data, salt, expires: Date.now() + ttl, teacherAnswers: old?.teacherAnswers };
      const usable = incoming.some((p) => successful(p.coverage));
      if (state && usable) {
        const revision = state.revision;
        try {
          await transaction((current) => {
            if (current.revision !== revision) throw new AccessError('conflict');
            return { revision: crypto.randomUUID(), record };
          }, signal);
          saved = true;
          this.#bus?.postMessage('changed');
        } catch (e) {
          signal.throwIfAborted();
          if (e instanceof AccessError && e.message === 'conflict') throw e;
          storageError = true;
        }
      }
      signal.throwIfAborted();
      this.#credentials = credentials;
      if (saved) setTabAnswers();
      this.#saved = saved || (!usable && !!old && this.#saved);
      this.#show(usable || !old ? record : { ...old, data });
      const coverage = incoming.map(p => p.coverage);
      const incomplete = sources.filter(source => {
        const parts = coverage.filter(p => p.request.source === source);
        if (source === 'schedule' && auto && !parts.length) return lessonGaps(data).length > 0;
        if (!parts.length || parts.some(p => !successful(p))) return true;
        if (source === 'schedule' && auto && lessonGaps(data).length) return true;
        const summary = sourceCoverage(data, source);
        return (summary.missing.length > 0 && !(auto && source === 'schedule')) ||
          summary.parts.some(p => p.stale) ||
          parts.some(p => p.status === 'partial' && p.issues.some(i =>
            i.level !== 'info' && i.code !== 'clipped' && i.code !== 'gap'));
      });
      return { data, saved, storageError, coverage, incomplete, interrupted: transport.interrupted };
    } catch (e) {
      if (
        !signal.aborted &&
        e instanceof AccessError &&
        ['auth', 'accountChanged', 'denied', 'unverified', 'conflict'].includes(e.message)
      )
        this.logout(false);
      throw e;
    }
  }
  teacherAnswers(snapshot: Snapshot): TeacherAnswers {
    const record = this.#current;
    if (!record || record.expires <= Date.now() || snapshot.scope.profile !== record.data.scope.profile)
      return {};
    return record.teacherAnswers ?? (this.#saved ? {} : tabAnswers());
  }
  async rememberTeachers(snapshot: Snapshot, values: TeacherAnswers) {
    const record = this.#current;
    if (!record || record.expires <= Date.now() || snapshot.scope.profile !== record.data.scope.profile)
      return;
    const teacherAnswers = validAnswers(values);
    record.teacherAnswers = teacherAnswers;
    if (!this.#saved) {
      setTabAnswers(teacherAnswers);
      return;
    }
    // Same record, consent and deadline. Never recreate an expired/deleted copy.
    await transaction(state => {
      const prior = state.record;
      if (!prior || prior.expires !== record.expires || prior.salt !== record.salt ||
        prior.data.scope.profile !== record.data.scope.profile) return state;
      return { revision: crypto.randomUUID(), record: { ...prior, teacherAnswers } };
    }, this.#job?.signal);
  }
  async save() {
    const data = this.data,
      job = this.#job;
    if (!data || !this.#current || !job || !data.parts.some(successful))
      throw new AccessError('empty');
    const record = { ...this.#current, expires: Date.now() + ttl };
    await transaction((state) => {
      if (state.record) {
        const prior = state.record.data;
        if (prior.scope.profile !== data.scope.profile) throw new AccessError('accountChanged');
        if (
          !samePeriod(prior.period, data.period) ||
          prior.period.cutoff > data.period.cutoff ||
          !coversPrevious(prior, data)
        )
          throw new AccessError('conflict');
      }
      return { revision: crypto.randomUUID(), record };
    }, job.signal);
    job.signal.throwIfAborted();
    this.#saved = true;
    setTabAnswers();
    this.#show(record);
    this.#bus?.postMessage('changed');
  }
  logout(notify = true) {
    this.#saved = false;
    if (notify) setTabAnswers();
    this.#job?.abort();
    this.#job = undefined;
    this.#credentials = undefined;
    this.#current = undefined;
    clearTimeout(this.#timer);
    this.#clear();
    if (notify) this.#bus?.postMessage('logout');
  }
  async remove() {
    this.logout();
    await transaction(() => ({ revision: crypto.randomUUID() }));
    cleanLegacy();
    if ((await transaction((s) => s)).record) throw new AccessError('conflict');
  }
  dispose() {
    this.logout(false);
    this.#bus?.close();
    if (typeof window !== 'undefined') window.removeEventListener('pagehide', this.#page);
  }
}
