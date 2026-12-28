export type Day = string; // YYYY-MM-DD
export type Moment = string; // YYYY-MM-DDTHH:mm:ss, местное время
export type Key = string; // непрозрачная ссылка внутри профиля, не реквизит ЛК
export type Maybe<T> = T | null;
export type Range<T> = { from: T; until: T }; // [from,until)
export type Days = Range<Day>;
export type Clock = { at: Moment; precision: 'minute' | 'second' };
export type Length = { seconds: number; precision: 'minute' | 'second' };
export type Period = {
  mode: 'calendar' | 'term' | 'academic' | 'study';
  campaign: string;
  bounds: Days;
  cutoff: Moment;
  zone: 'Asia/Yekaterinburg';
  terms: Key[];
  calendar: 'official' | 'assumed' | 'unknown';
};
export type Scope = { profile: Key; program: Maybe<Key>; group: Maybe<Key> };
export type Target =
  | { source: 'scud' | 'attendance' | 'loans'; days: Days }
  | { source: 'schedule'; days: Days; start: Day }
  | {
      source: 'study' | 'progress' | 'educ' | 'portfolio' | 'statements' | 'dialogs' | 'holdings';
      days: null;
    };
export type Request = Scope &
  Target & {
    run: Key;
    part: Key;
    period: Period;
    page: Maybe<number>;
    view: Maybe<Key>;
  };
export type Failure =
  | 'auth'
  | 'denied'
  | 'limit'
  | 'network'
  | 'http'
  | 'encoding'
  | 'cancelled'
  | 'accountChanged';
export type Delivery = { request: Request; received: Moment; http: Maybe<number> } & (
  | { ok: false; reason: Failure }
  | { ok: true; text: string } // только до возврата из parse
);
export type Code =
  | Failure
  | 'wrongPage'
  | 'schema'
  | 'filter'
  | 'clipped'
  | 'outside'
  | 'gap'
  | 'archive'
  | 'pagination'
  | 'groupMismatch'
  | 'unknownGroup'
  | 'unknownTerm'
  | 'subgroup'
  | 'legend'
  | 'badSpan'
  | 'badDate'
  | 'open'
  | 'order'
  | 'duration'
  | 'conflict'
  | 'duplicate'
  | 'ambiguous'
  | 'unknownMark'
  | 'undated'
  | 'visibility'
  | 'unsupported'
  | 'incompleteDay'
  | 'missingData'
  | 'scaleConflict'
  | 'noBase'
  | 'stale'
  | 'notApplicable';
export type Issue = {
  code: Code;
  level: 'info' | 'restrict' | 'reject';
  row: Maybe<number>;
  fact: Maybe<Key>;
  days: Maybe<Days>;
  count: number;
};
export type Status = 'complete' | 'empty' | 'partial' | 'unknown' | 'error' | 'na';
export type Coverage = {
  request: Request;
  received: Moment;
  http: Maybe<number>;
  returned: Maybe<Days>;
  actualGroup: Maybe<Key>;
  observed: Maybe<Days>;
  accepted: Days[];
  missing: Days[];
  list: 'complete' | 'more' | 'unknown';
  status: Status;
  issues: Issue[];
  read: number;
  rejected: number;
  parser: string;
  schema: string;
};
export type Tri = 'yes' | 'no' | 'unknown';
export type Ref = { program: Maybe<Key>; group: Maybe<Key> };
export type TermRef = Ref & { term: Maybe<Key> };
export type Study =
  | {
      kind: 'program';
      program: Key;
      level: Maybe<Key>;
      field: Maybe<Key>;
      profileTrack: Maybe<Key>;
      form: Maybe<Key>;
      qualification: Maybe<Key>;
      institute: Maybe<Key>;
      course: Maybe<number>;
      plan: Maybe<Key>;
    }
  | {
      kind: 'term';
      term: Key;
      program: Key;
      number: number;
      academicStart: Maybe<number>;
      days: Maybe<Days>;
      evidence: 'official' | 'assumed' | 'unknown';
    }
  | ({
      kind: 'order';
      action: 'admit' | 'move' | 'leave' | 'restore' | 'suspend' | 'other';
      signed: Maybe<Day>;
      effective: Maybe<Day>;
      previous: Maybe<Key>;
    } & Ref)
  | ({
      kind: 'membership';
      from: Maybe<Day>;
      until: Maybe<Day>;
      active: Tri;
      evidence: Key[];
      certainty: 'confirmed' | 'bounded' | 'unknown';
    } & Ref)
  | ({
      kind: 'assignment';
      subject: Key;
      subgroup: Key;
      format?: Key;
      profile?: Key;
      slotKeys?: Key[];
      variants?: string;
      days: Days;
      via: 'source' | 'choice';
    } & Ref);
export type Point = { building: Maybe<Key>; gate: Maybe<Key> };
export type Segment = {
  css: 'p-g' | 'p-r' | 'p-gr' | 'p-lb2' | 'p-lb3' | 'p-or' | 'unknown';
  meaning:
    | 'campus'
    | 'target'
    | 'other'
    | 'none'
    | 'housing'
    | 'campusOrder'
    | 'housingOrder'
    | 'unknown';
  start: Maybe<Clock>;
  end: Maybe<Clock>;
  reported: Maybe<Length>;
  left: Maybe<Point>;
  right: Maybe<Point>;
  boundary: 'both' | 'leftOnly' | 'rightOnly' | 'neither';
  issues: Code[];
};
export type Access =
  | {
      kind: 'day';
      day: Day;
      legend: Maybe<Key>;
      segments: Segment[];
      closed: boolean;
      scale: 'usable' | 'partial' | 'noMarks' | 'unknown';
    }
  | {
      kind: 'edge';
      time: Clock;
      direction: 'in' | 'out';
      point: Point;
      location?: { building: string; gate: string };
      origins: Key[];
    }
  | { kind: 'visit'; start: Clock; end: Clock; edges: Key[]; origins: Key[] }
  | {
      kind: 'check';
      scope?: 'academicOnly' | 'unknown';
      days: Days;
      total: Maybe<Length>;
      average: Maybe<Length>;
      base: Maybe<number>;
    };
export type Lesson = Ref & {
  kind: 'lesson';
  slot: Key;
  origin: 'schedule' | 'attendance';
  pair: Maybe<number>;
  start: Clock;
  end: Clock;
  subject: Key;
  format: Key;
  subgroup: Maybe<Key>;
  common: Tri;
  room: Maybe<Key>;
  building: Maybe<Key>;
  teachers: Key[];
  teacherNames?: Record<Key, string>;
  modality: 'onsite' | 'online' | 'mixed' | 'unknown';
  gates: Tri;
  state: 'planned' | 'cancelled' | 'replaced' | 'held' | 'unknown';
  replaces: Maybe<Key>;
  legend: Maybe<Key>;
  segments: Maybe<Segment[]>;
  reported: Maybe<Length>;
};
export type Resolution = {
  kind: 'slot';
  candidates: Key[];
  selected: Maybe<Key>;
  evidence: Key[];
  decision: 'resolved' | 'ambiguous' | 'conflict' | 'excluded';
  observable: Tri;
  inferred?: 'attendance' | 'teacher' | 'schedule' | 'shared';
};
export type Mark =
  | { type: 'five'; value: 2 | 3 | 4 | 5 }
  | { type: 'binary'; pass: boolean }
  | { type: 'otherScale'; scale: Key; value: number }
  | { type: 'unassessed' | 'absent' | 'blank' | 'na' | 'unknown' | 'conflict' };
export type Module = {
  mark: Mark;
  skips: Maybe<number>;
  skipUnit: 'lk' | 'hour' | 'lesson';
  posted: Maybe<Day>;
};
export type Academic = TermRef &
  (
    | {
        kind: 'control';
        subject: Key;
        control: Key;
        point: Maybe<Key>;
        attempt: Maybe<Key>;
        current: Tri;
        required: Tri;
        modules: [Module, Module];
        final: Mark;
        posted: Maybe<Day>;
        teachers: Key[];
      }
    | { kind: 'summary'; m1: Maybe<number>; m2: Maybe<number>; final: Maybe<number> }
    | {
        kind: 'course';
        plan: Key;
        subject: Key;
        credits: Maybe<number>;
        hours: Maybe<number>;
        syllabi: Key[];
      }
    | {
        kind: 'link';
        course: Key;
        competency: Key;
        stage: Maybe<Key>;
        control: Maybe<Key>;
        result: Maybe<Key>;
      }
    | { kind: 'work'; subject: Key; point: Key }
  );
export type Dating =
  | { type: 'day'; day: Day }
  | { type: 'event'; start: Day; last: Day }
  | { type: 'uncertain'; possible: Days }
  | { type: 'year'; year: number }
  | { type: 'unknown' };
export type Achievement = {
  kind: 'achievement';
  date: Dating;
  completed: Tri;
  fields: Key[];
  approval: 'accepted' | 'declined' | 'waiting' | 'draft' | 'unknown';
  archived: Tri;
  visibility: 'public' | 'private' | 'unknown';
  visibilityProof: Maybe<Key>;
  level: Maybe<Key>;
  city: Maybe<Key>;
  project: Maybe<Key>;
  research: Maybe<Key>;
} & (
  | { category: 'talk'; conference: Maybe<Key>; talk: Key }
  | { category: 'paper'; paper: Key; journal: Maybe<Key>; pages: Maybe<number>; coauthored: Tri }
  | {
      category: 'participation';
      event: Maybe<Key>;
      organizer: Maybe<Key>;
      role: Maybe<Key>;
      nomination: Maybe<Key>;
      award: Maybe<Key>;
    }
  | { category: 'ip' | 'thanks' | 'sport'; distinction: Maybe<Key> }
);
export type Service =
  | {
      kind: 'statement';
      filed: Maybe<Day>;
      category: Maybe<Key>;
      status: Maybe<Key>;
      executed: Maybe<Day>;
    }
  | { kind: 'sentAggregate'; days: Days; count: number; cutoff: Moment }
  | { kind: 'dialogs'; teacherCount: Maybe<number>; unread: Maybe<number>; more: Tri }
  | {
      kind: 'loan';
      action: 'issue' | 'return' | 'renew';
      day: Day;
      loan: Maybe<Key>;
      copy: Maybe<Key>;
      edition: Maybe<Key>;
    }
  | { kind: 'holding'; copy: Key; edition: Maybe<Key> };
export type Fact = {
  key: Key;
  parts: Key[];
  identity: 'stable' | 'compound' | 'local';
  issues: Code[];
} & (Study | Access | Lesson | Resolution | Academic | Achievement | Service);
export type Parsed = { coverage: Coverage; facts: Fact[]; remaining: Days[] };
export type Snapshot = {
  scope: Scope;
  period: Period;
  schema: string;
  method: string;
  selections: Key[];
  parts: Coverage[];
  staleParts: Key[];
  facts: Fact[];
};
export type Scalar = number | string | boolean;
export type Value = Scalar | Scalar[] | { bucket: Key; value: Scalar; base: Maybe<number> }[];
export type Result = {
  key: string;
  period: Period;
  audience: 'personal' | 'public';
  value: Maybe<Value>;
  unit: string;
  base: Maybe<number>;
  numerator: Maybe<number>;
  denominator: Maybe<number>;
  bounds: Maybe<{ low: number; high: number }>;
  status: Status;
  parts: Key[];
  stale: boolean;
  exclusions: Issue[];
  method: string;
  formula: string;
};
export type Of<K extends Fact['kind']> = Extract<Fact, { kind: K }>;
