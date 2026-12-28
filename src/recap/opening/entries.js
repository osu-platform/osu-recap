import { enrolled, of } from "../core/snapshot.ts";
import { contains, windowOf } from "../core/time.ts";

function buildingId(value) {
  const name = value?.trim().replace(/^корп(?:ус)?\.?\s*/i, "").replace(/^№\s*/, "");
  if (/^ф\.?\s*о\.?\s*з\.?$/i.test(name)) return "ФОЗ";
  return name?.match(/^0*([1-9]\d*[а-яa-z]?)$/i)?.[1].toUpperCase() ?? "";
}

const plural = new Intl.PluralRules("ru");
export function entriesText(n) {
  return n + " " + ({one:"вход", few:"входа"}[plural.select(n)] ?? "входов");
}

export function entrances(snapshot) {
  const { facts, period, scope } = snapshot;
  const range = windowOf(period);
  const history = of(facts, "membership").filter(m =>
    m.program === scope.program && m.certainty === "confirmed");
  const buildings = new Map(), pairs = new Map(), seen = new Set();
  for (const e of of(facts, "edge")) {
    if (e.direction !== "in" || e.time.at >= period.cutoff || seen.has(e.key)) continue;
    const day = e.time.at.slice(0, 10);
    if (!contains(range, day) || !enrolled(facts, day, scope.program)) continue;
    if (history.length && !history.some(m => m.active === "yes" &&
      (!m.from || m.from <= day) && (!m.until || day < m.until))) continue;
    // The parser keys an edge by direction, timestamp and point, not just its day.
    seen.add(e.key);
    const id = buildingId(e.location?.building);
    const gate = e.location?.gate?.trim()
      .match(/^(?:т(?:урникет)?\.?\s*)?№?\s*0*([1-9]\d*[а-яa-z]?)$/i)?.[1].toUpperCase();
    const label = !id ? "Неизвестно" : id === "ФОЗ" ? id : "№ " + id;
    if (!buildings.has(id)) buildings.set(id, {id, label, count:0});
    buildings.get(id).count++;
    const key = id && gate ? id + "/" + gate : "?" + (e.point.gate ?? e.key);
    if (!pairs.has(key)) pairs.set(key, {id, label, gate, count:0});
    pairs.get(key).count++;
  }
  const total = seen.size;
  if (!total) return null;
  const rank = (a,b) => b.count-a.count || a.id.localeCompare(b.id,"ru",{numeric:true});
  const rows = [...buildings.values()].sort(rank);
  const [first, second] = rows;
  const leader = first.id && first.count !== second?.count ? first : null;
  const [best, next] = [...pairs.values()].sort(rank);
  const gate = best.id && best.gate && best.count !== next?.count ? best : null;
  return {total, rows, leader, gate};
}
