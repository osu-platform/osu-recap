import { streakData } from "./attendance.js";
import { gapData } from "./gap.js";
import { gradesData } from "./grades.js";
import { rhythmData } from "./rhythm.js";
import { studyData } from "./study.js";
import { teacherData } from "./teachers.js";

function card(value, label, detail = "") {
  return { value: String(value), label, detail };
}

const plural = new Intl.PluralRules("ru");
export function quantity(n, one, few, many) {
  return n + " " + ({ one, few }[plural.select(n)] ?? many);
}

const days = n => quantity(n, "день", "дня", "дней");
const pairs = n => quantity(n, "пара", "пары", "пар");

// Only aggregates belong here.
export function shareFact(story, { snapshot, pass, data, day, year }) {
  switch (story.id) {
    case "opening":
      return card(year, "Мой год в ОГУ");
    case "campus-time":
      return card(pass.duration, "Моё время в университете", pass.days);
    case "entrances":
      return card(quantity(data.total, "вход", "входа", "входов"), "За год в ОГУ");
    case "familiar-gate":
      return card(quantity(data.gate.count, "проход", "прохода", "проходов"), "Мой привычный вход", "Через один турникет");
    case "longest-day":
      return card(day.duration, "Мой самый длинный день", "В стенах университета");
    case "rhythm": {
      const { fact, rings } = rhythmData(snapshot);
      if (fact) return card(fact.amount, fact.arrival ? "Ранние приходы" : "Поздние уходы",
        fact.arrival ? "До девяти утра" : "С шести вечера");
      return card(days(rings[0].times.length), "Мой ритм в ОГУ", "В расчёте");
    }
    case "study":
      return card(pairs(studyData(snapshot).total), "В моём расписании");
    case "quiz":
      return card(quantity(studyData(snapshot).ranking.length, "предмет", "предмета", "предметов"), "Мои предметы", "В расписании");
    case "teachers":
      return card(quantity(teacherData(snapshot).total, "преподаватель", "преподавателя", "преподавателей"), "Кто меня учил", "За год в ОГУ");
    case "gap": {
      const { minutes } = gapData(snapshot);
      const h = Math.floor(minutes / 60), m = minutes % 60;
      return card([h && h + " ч", m && m + " мин"].filter(Boolean).join(" "), "Моё самое длинное окно", "Между парами");
    }
    case "streak":
      return card(pairs(streakData(snapshot).count), "Моя лучшая серия", "Подряд без пропусков");
    case "grades": {
      const { mean, credits } = gradesData(snapshot);
      return mean == null ? card(quantity(credits, "зачёт", "зачёта", "зачётов"), "Мои зачёты")
        : card(mean.toFixed(2).replace(".", ","), "Мой средний балл", "По итоговым оценкам");
    }
    case "early":
    case "shortest":
    case "dawn":
    case "weekday":
    case "crossing":
    case "sport":
    case "presence":
    case "subject-presence":
    case "single": {
      const { value, label, detail } = story.share;
      return card(value, label, detail);
    }
    default:
      throw new Error("Unsupported story");
  }
}
