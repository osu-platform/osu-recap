import { enrolled, of, resolveSlots } from "../core/snapshot.ts";
import { contains, windowOf } from "../core/time.ts";

function building(edge) {
  if (edge?.issues?.length || !edge?.point?.building || !edge.point.gate ||
      !edge.location?.gate?.trim()) return null;
  const name = edge.location.building?.trim().toUpperCase()
    .replace(/^КОРП(?:УС)?\.?\s*/, "").replace(/^№?\s*0*/, "");
  if (/^Ф\.?\s*О\.?\s*З\.?$/.test(name)) return "ФОЗ";
  return /^(1|2|3|4|6|16|17|20)$/.test(name) ? name : null;
}

export function crossingData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { facts, period, scope } = snapshot;
  const range = windowOf(period);
  const edges = new Map(), pairs = new Map(), seen = new Set();
  for (const e of of(facts, "edge")) edges.set(e.key, edges.has(e.key) ? null : e);
  for (const visit of of(facts, "visit")) {
    if (visit.issues?.length || visit.edges?.length !== 2) continue;
    const [a, b] = visit.edges.map(key => edges.get(key));
    if (a?.direction !== "in" || b?.direction !== "out" ||
        a.time.at !== visit.start.at || b.time.at !== visit.end.at ||
        a.time.at >= b.time.at || b.time.at >= period.cutoff) continue;
    const day = a.time.at.slice(0, 10);
    if (!b.time.at.startsWith(day) || !contains(range, day) ||
        !enrolled(facts, day, scope.program)) continue;
    const from = building(a), to = building(b);
    if (!from || !to || from === to || a.point.building === b.point.building ||
        a.point.gate === b.point.gate || seen.has(a.key) || seen.has(b.key)) continue;
    seen.add(a.key);
    seen.add(b.key);
    const key = from + "/" + to;
    if (!pairs.has(key)) pairs.set(key, { from, to, count: 0 });
    pairs.get(key).count++;
  }
  const [best, next] = [...pairs.values()].sort((a, b) => b.count - a.count);
  return best ? { ...best, tied: best.count === next?.count } : null;
}

function venue(room) {
  const name = room?.toLowerCase().replace(/[\s«»"“”„.№]/g, "").replace(/^ауд/, "");
  if (/^(ст|стадион)прогресс$/.test(name)) return "Стадион «Прогресс»";
  if (/^фоз(?:[-–]?спортзал)?$/.test(name)) return "ФОЗ";
  if (/^3[-–]111[аa]$/.test(name)) return "Зал в 3-м корпусе";
  if (/^общ7[-–]011$/.test(name)) return "Зал в общежитии № 7";
  return null;
}

export function sportData(snapshot) {
  if (!snapshot?.facts || !snapshot.period) return null;
  const { lessons } = resolveSlots(snapshot.facts, snapshot.period);
  const places = new Map();
  let count = 0;
  for (const l of lessons) {
    if (l.issues?.includes("conflict") || l.modality === "online" ||
        !/^(пз|практика|практическое занятие|физра|фк)$/i.test(l.format?.trim())) continue;
    const subject = l.subject?.toLowerCase().trim().replace(/\s+/g, " ") ?? "";
    const place = venue(l.room);
    if (subject.includes("программирован")) continue;
    if (!/физическ(?:ая|ой|ую) (?:культур|подготовк|воспитани)|физическое воспитание|^(офп|физра|фк)$/.test(subject) &&
        !(place && /^(спорт|волейбол|баскетбол|футбол|лёгкая атлетика|плавание|фитнес|гимнастика)$/.test(subject))) continue;
    count++;
    if (place) places.set(place, (places.get(place) ?? 0) + 1);
  }
  return count ? { count, places: [...places].sort((a, b) => b[1] - a[1]) } : null;
}
