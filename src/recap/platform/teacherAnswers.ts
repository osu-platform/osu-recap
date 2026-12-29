import type { Snapshot } from '../core/types.ts';

export type TeacherAnswers = Record<string, string | null>;
type Question = { key: string; ids: string[] };
const tabKey = 'osu-recap-teacher-answers-v1';
let memory: TeacherAnswers = {};

// Only opaque question and option digests ever leave the component. A null
// answer is an explicit skip, distinct from a missing or invalid answer.
export function validAnswers(value: unknown): TeacherAnswers {
  const digest = /^[a-f0-9]{64}$/;
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([key, id]) =>
    digest.test(key) && (id === null || (typeof id === 'string' && digest.test(id)))));
}

export function tabAnswers(): TeacherAnswers {
  try {
    return { ...validAnswers(JSON.parse(sessionStorage.getItem(tabKey) ?? '{}')), ...memory };
  } catch {
    return memory;
  }
}

export function setTabAnswers(answers?: TeacherAnswers) {
  memory = validAnswers(answers);
  try {
    if (answers) sessionStorage.setItem(tabKey, JSON.stringify(memory));
    else sessionStorage.removeItem(tabKey);
  } catch {
    // Private mode may only allow in-memory storage.
  }
}

async function hash(fields: unknown[]) {
  const bytes = new TextEncoder().encode(JSON.stringify(fields));
  const raw = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(raw), b => b.toString(16).padStart(2, '0')).join('');
}

export async function answerSheet(snapshot: Snapshot, questions: Question[], saved: TeacherAnswers) {
  const profile = snapshot.scope?.profile;
  const previous = validAnswers(saved);
  const entries = await Promise.all(questions.map(async ({ key, ids }) => {
    const identity = await hash([profile, key, [...ids].sort()]);
    const options = await Promise.all(ids.map(id => hash([identity, id])));
    return { key, identity, options };
  }));
  const answers = new Map<string, number>();
  const pending = new Set<string>();
  for (const { key, identity, options } of entries) {
    const value = profile ? previous[identity] : undefined;
    if (value === null) continue;
    const index = value === undefined ? -1 : options.indexOf(value);
    if (index < 0) pending.add(key);
    else answers.set(key, index);
  }
  return {
    answers, pending,
    encode(next: Map<string, number>): TeacherAnswers {
      if (!profile) return {};
      return Object.fromEntries(entries.map(({ key, identity, options }) =>
        [identity, options[next.get(key) ?? -1] ?? null]));
    },
  };
}
