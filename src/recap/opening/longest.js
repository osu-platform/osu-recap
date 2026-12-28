import { of, enrolled, resolveSlots } from "../core/snapshot.ts";
import { DAY, stamp, clip, total, contains, iso } from "../core/time.ts";
import { campusTimeline } from "./seasonPass.js";
import { entriesText } from "./entries.js";

const plural = new Intl.PluralRules("ru");
const dateFormat = new Intl.DateTimeFormat("ru", {
  weekday:"long", day:"numeric", month:"long", timeZone:"UTC",
});

export function duration(seconds) {
  const h = Math.floor(seconds/3600), m = Math.floor(seconds/60)%60;
  return [h && h+" ч", m && m+" мин"].filter(Boolean).join(" ") || "Меньше минуты";
}

function personalSchedule(s, day) {
  // Coverage is date-specific. A gap on another date cannot invalidate this one.
  const covered = s.parts.some(p => p.request.source === "schedule" &&
    p.accepted.some(range => contains(range,day)) && p.list !== "more" &&
    !p.issues.some(i => i.level !== "info" && (!i.days || contains(i.days,day))));
  const members = of(s.facts,"membership").filter(m =>
    (!s.scope.program || s.scope.program === m.program) &&
    (!m.from || m.from <= day) && (!m.until || day < m.until));
  if (members.length !== 1 || members[0].certainty !== "confirmed" ||
      members[0].active !== "yes" || !members[0].group) return null;
  const candidates = s.facts.filter(f => f.kind === "lesson" && f.start.at.startsWith(day) &&
    f.program === members[0].program && f.group === members[0].group &&
    f.state !== "cancelled" && f.state !== "replaced");
  if (!candidates.length) return null;
  const keys = new Set(candidates.map(l => l.slot));
  const {slots, lessons} = resolveSlots(s.facts,s.period);
  const selected = slots.filter(slot => keys.has(slot.key));
  const known = new Set(selected.filter(slot => slot.decision === "resolved" && !slot.inferred)
    .map(slot => slot.selected));
  const plan = lessons.filter(l => known.has(l.key) && l.modality === "onsite" &&
    candidates.some(c => c.key === l.key) && l.state !== "unknown" &&
    stamp(l.end.at) > stamp(l.start.at));
  const complete = covered && day < s.period.cutoff.slice(0,10) &&
    candidates.every(l => !l.issues.includes("conflict")) && selected.length === keys.size &&
    selected.every(slot => !slot.inferred && (slot.decision === "excluded" ||
      plan.some(l => l.key === slot.selected)));
  const unique = [...new Map(plan.map(l => [l.start.at+"/"+l.end.at, l])).values()]
    .sort((a,b) => a.start.at.localeCompare(b.start.at));
  return { complete, lessons:unique };
}

function extra(s, day, spans, count, record, median) {
  const { lessons = [], complete } = personalSchedule(s, day) ?? {};
  if (complete && lessons.length) {
    const start = stamp(day);
    const last = Math.max(...lessons.map(l => stamp(l.end.at)));
    const after = total(clip(spans,last,start+DAY));
    const before = total(clip(spans,start,stamp(lessons[0].start.at)));
    if (after >= 3600) return "После последней пары по расписанию в ОГУ — ещё "+duration(after);
    if (before >= 3600) return "До первой пары по расписанию в ОГУ — "+duration(before);
  }
  if (lessons.length >= 5) {
    const n = lessons.length;
    const word = {one:"пара",few:"пары"}[plural.select(n)] ?? "пар";
    return (complete ? "В расписании " : "В расписании как минимум ")+n+" "+word;
  }
  if (count >= 3) return entriesText(count)+" за день";
  if (record.base >= 5 && median > 0 && record.value/median >= 1.5) {
    const n = Math.round(10*record.value/median)/10;
    return "В "+n.toLocaleString("ru")+" "+(n%1 || plural.select(n)==="few" ? "раза" : "раз")+" дольше обычного";
  }
  return "";
}

export function longestDay(s, {metrics, visits} = campusTimeline(s)) {
  const record = metrics["campus.longest"];
  if (record?.audience !== "personal" || !record.value || record.base < 2) return null;
  // campusDay already applies the local window, enrollment and cutoff. Intersect
  // with the same full-day set as campus.longest before breaking ties.
  const full = new Set(of(s.facts,"day").filter(d => d.closed && d.scale === "usable" &&
    enrolled(s.facts,d.day)).map(d => d.day));
  const winners = [...visits].filter(([d,t]) => t === record.value && full.has(d))
    .map(([d]) => d).sort();
  const day = winners[0];
  if (!day) return null;
  const midnight = stamp(day), cutoff = stamp(s.period.cutoff);
  const visitsInRange = of(s.facts,"visit").filter(v => stamp(v.end.at) <= cutoff)
    .map(v => [stamp(v.start.at),stamp(v.end.at)]);
  const spans = clip(visitsInRange,midnight,Math.min(midnight+DAY,cutoff));
  if (total(spans) !== record.value) return null;
  const first = spans[0][0], last = spans.at(-1)[1];
  const edges = of(s.facts,"edge").filter(e => e.time.at.startsWith(day) && stamp(e.time.at)<cutoff);
  const entries = new Set(edges.filter(e => e.direction==="in").map(e => e.key));
  const date = dateFormat.format(midnight*1000);
  return {
    day, month:Number(day.slice(5,7))-1, date:date[0].toUpperCase()+date.slice(1),
    title:winners.length>1 ? "Один из самых длинных дней" : "Самый длинный день",
    first, last, spans, seconds:record.value, duration:duration(record.value),
    start:visitsInRange.some(([a]) => a===first) ? iso(first).slice(11,16) : "",
    end:last<midnight+DAY && visitsInRange.some(([,b]) => b===last) ? iso(last).slice(11,16) : "",
    fact:extra(s,day,spans,entries.size,record,metrics["campus.median"]?.value),
  };
}
