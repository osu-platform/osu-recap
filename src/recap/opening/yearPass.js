import { calendar, campusTimeline, seasonPass } from "./seasonPass.js";
import { studyData } from "./study.js";
import { gradesData } from "./grades.js";
import { presenceData } from "./presence.js";
import { quantity } from "./shareFact.js";

const pairs = n => quantity(n, "пара", "пары", "пар");

export function yearPassData(snapshot) {
  const timeline = campusTimeline(snapshot);
  const period = calendar(snapshot, timeline.visits.keys().next().value);
  const first = timeline.metrics["study.first_year"]?.value === true;
  const autumn = period.started && period.sequence[0] >= 7 && period.sequence[0] <= 10;
  const year = Number(snapshot.period.bounds.from.slice(0, 4));
  const title = first && autumn ? "Моя первая осень в ОГУ" :
    period.started ? "В ОГУ с начала учёбы" : "Мой " + year + " в ОГУ";
  return finaleData(year, title, seasonPass(snapshot, timeline)?.duration,
    studyData(snapshot), presenceData(snapshot), gradesData(snapshot));
}

export function finaleData(year, title, time, study, attendance, results) {
  const count = study?.ranking.length;
  const subjects = count ? quantity(count, "дисциплина", "дисциплины", "дисциплин") : "";
  const schedule = study && pairs(study.total);
  const hero = time ? [time, "в университете"] : schedule ? [schedule, "в расписании"] : [];
  const line = [time && schedule && schedule + " в расписании", subjects].filter(Boolean).join(" · ");
  const options = [];
  if (attendance) {
    const { attended, known, percent } = attendance;
    const base = attended + " из " + known + " пар с данными";
    // A single visit changes a rate based on fewer than ten lessons by over ten points.
    options.push({ key: "presence", label: "Посещаемость",
      value: known < 10 ? "" : attended && !percent ? "<1%" : percent + "%",
      caption: known < 10 ? "Посещено " + base : "посещаемость", detail: known < 10 ? "" : base });
  }
  if (results) {
    const { mean, grades, credits } = results;
    const fives = grades.find(g => g.grade === 5)?.count;
    const total = grades.reduce((sum, g) => sum + g.count, 0);
    const marks = fives ? quantity(fives, "пятёрка", "пятёрки", "пятёрок") :
      total && quantity(total, "итоговая оценка", "итоговые оценки", "итоговых оценок");
    const detail = [marks, credits && quantity(credits, "зачёт", "зачёта", "зачётов")].filter(Boolean).join(" · ");
    options.push({ key: "grades", label: credits && !total ? "Зачёты" : credits ? "Оценки и зачёты" : "Оценки",
      value: mean == null ? "" : mean.toFixed(2).replace(/0$/, "").replace(".", ","),
      caption: mean == null ? detail : "средний балл", detail: mean == null ? "" : detail });
  }
  return { year, title, hero, line, options };
}

export function passSummary({ title, hero, line, options }, selected = []) {
  const rows = options.filter(row => selected.includes(row.key));
  const greeting = "С Новым годом!";
  return { label: title, hero, line, rows, greeting,
    detail: [...hero, line, ...rows.flatMap(r => [r.value, r.caption, r.detail]), greeting].filter(Boolean).join(" · ") };
}
