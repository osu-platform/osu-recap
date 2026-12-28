export type Visit = readonly [start: number, end: number]; // local seconds since midnight
export type LongDay = { date: string; visits: readonly Visit[]; fullDays: number };
export type Gate = { building: string; gate: string; count: number; entries: number };
export type Extra = {
  total: number;
  outside: number;
  before: number;
  between: number;
  after: number;
  free: number;
};
export type Keeper = { weekday: number; seconds: number };
export type BookData = {
  longest?: LongDay;
  gate?: Gate;
  extra?: Extra;
  keeper?: Keeper;
  // Only an explicitly approved projection may be exported.
  publicKeeper?: Keeper;
};
export const weekdays = [
  'воскресенье',
  'понедельник',
  'вторник',
  'среда',
  'четверг',
  'пятница',
  'суббота',
];
export const genitive = [
  'воскресенья',
  'понедельника',
  'вторника',
  'среды',
  'четверга',
  'пятницы',
  'субботы',
];
export const pluralDays = [
  'воскресеньям',
  'понедельникам',
  'вторникам',
  'средам',
  'четвергам',
  'пятницам',
  'субботам',
];
export function form(n: number, one: string, few: string, many: string) {
  if (n % 100 >= 11 && n % 100 <= 14) return many;
  return n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many;
}
export const pad = (n: number) => String(n).padStart(2, '0');
export const clock = (sec: number) =>
  pad(Math.floor(sec / 3600)) +
  ':' +
  pad(Math.floor(sec / 60) % 60) +
  (sec % 60 ? ':' + pad(sec % 60) : '');
export function duration(sec: number) {
  const h = Math.floor(sec / 3600),
    m = Math.floor(sec / 60) % 60,
    s = sec % 60;
  if (h && !m && !s) return h + ' ' + form(h, 'час', 'часа', 'часов');
  return [h && h + ' ч', m && m + ' мин', s && s + ' с'].filter(Boolean).join(' ') || '0 мин';
}
export const positive = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
const nonnegative = (n: unknown): n is number => n === 0 || positive(n);
export const dayDate = (day: string) => new Date(day + 'T00:00:00Z');
export const spent = (d: LongDay) => d.visits.reduce((sum, [a, b]) => sum + b - a, 0);
export function validDay(d: LongDay) {
  return (
    positive(d.fullDays) &&
    Number.isFinite(+dayDate(d.date)) &&
    dayDate(d.date).toISOString().slice(0, 10) === d.date &&
    d.visits.length > 0 &&
    d.visits.every(
      ([a, b], i) =>
        nonnegative(a) && positive(b) && a < b && b <= 86400 && (!i || a > d.visits[i - 1][1]),
    )
  );
}
export const validGate = (g: Gate) =>
  positive(g.count) &&
  positive(g.entries) &&
  g.count <= g.entries &&
  !!g.building.trim() &&
  !!g.gate.trim();
export const validExtra = (x: Extra) =>
  positive(x.total) &&
  positive(x.outside) &&
  x.outside <= x.total &&
  [x.before, x.between, x.after, x.free].every(nonnegative) &&
  x.before + x.between + x.after + x.free === x.outside;
export const validKeeper = (k: Keeper) =>
  positive(k.seconds) && nonnegative(k.weekday) && k.weekday < 7;
