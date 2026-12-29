import React from "react";
import { smooth } from "./entryMap";
import { gradesData } from "./grades.js";
import "./grades.css";

const names = {
  5: ["пятёрка", "пятёрки", "пятёрок"],
  4: ["четвёрка", "четвёрки", "четвёрок"],
  3: ["тройка", "тройки", "троек"],
  2: ["двойка", "двойки", "двоек"],
};
const colors = { 5: "#ffda88", 4: "#93ecdb", 3: "#a6cfff", 2: "#dfbdff" };

function label(n, forms = ["зачёт", "зачёта", "зачётов"]) {
  if (n % 100 >= 11 && n % 100 <= 14) return forms[2];
  const digit = n % 10;
  return forms[digit === 1 ? 0 : digit >= 2 && digit <= 4 ? 1 : 2];
}

function periodName(period) {
  if (period.mode === "calendar") return period.bounds.from.slice(0, 4);
  if (period.mode === "term") return "семестр";
  return period.mode === "academic" ? "учебный год" : "время учёбы";
}

function details(heading, period, { grades, credits, controls }) {
  const total = grades.reduce((sum, row) => sum + row.count, 0);
  const kinds = { exams: "Экзамены", graded: "Дифзачёты", course: "Курсовые", other: "Прочие" };
  return {
    label: "Подробнее",
    title: heading,
    content: <div className="grades-details">
      {total > 0 && <>
        <p>В расчёте среднего — {total} {label(total, ["оценка", "оценки", "оценок"])}.</p>
        {controls && <dl>
          {Object.entries(kinds).map(([key, name]) => controls[key] &&
            <div key={key}><dt>{name}</dt><dd>{controls[key]}</dd></div>)}
        </dl>}
      </>}
      {credits && <dl><div><dt>Обычные зачёты</dt><dd>{credits}</dd></div></dl>}
      <p>{period.mode === "calendar"
        ? `Берём результаты по дате в ведомости с 1 января по 31 декабря ${periodName(period)} года, независимо от семестра.`
        : "Учитываем результаты, выставленные в ведомости за выбранный период."}</p>
      {total > 0 && <p>Вес всех оценок одинаковый. Баллы модулей и обычные зачёты в среднее не входят.</p>}
    </div>,
  };
}

export function gradesStory(snapshot, renderCampus) {
  const data = gradesData(snapshot);
  if (!data) return null;
  const { mean, grades, credits } = data;
  const average = mean?.toFixed(2).replace(".", ",");
  const subject = average ? "Итоговые оценки" : "Зачёты";
  const period = periodName(snapshot.period);
  const calendar = snapshot.period.mode === "calendar";
  const when = (average ? "выставленные" : "полученные") + " в " + period + " году";
  const heading = calendar ? subject + ", " + when : subject + " за " + period;
  const maximum = Math.max(1, ...grades.map(g => g.count));
  const durationMs = average ? 4600 : 2800;
  const title = [heading, average && "Средний балл " + average,
    ...grades.map(g => g.count + " " + label(g.count, names[g.grade])),
    credits && credits + " " + label(credits)].filter(Boolean).join(" · ");
  return {
    id: "grades", title, durationMs,
    soundData: { count: average ? grades.length : 0 },
    action: details(heading, snapshot.period, data),
    scene(time) {
      const reveal = (start, length = 700) => smooth((time - start) / length);
      const rise = reveal(350, 1100);
      return <>
        {renderCampus(time)}
        <div className="grades" aria-hidden="true">
          <div className="grades-heading" style={{ opacity: reveal(0) }}>
            {calendar ? <>{subject},<br />{when}</> : heading}
          </div>
          <div style={{ opacity: rise, transform: `translateY(${12 * (1 - rise)}px)` }}>
            <strong>{average ? (mean * rise).toFixed(2).replace(".", ",").split("").map((digit, i) =>
              <span key={i}>{digit}</span>) : credits}</strong>
            {average ? "Средний балл" : label(credits)}
          </div>
          {average && <div className="grades-bars">
            {grades.map(({ grade, count }, index) => {
              const amount = reveal(1450 + 300 * index);
              return <div key={grade} style={{ opacity: amount }}>
                <b>{count}</b>
                <span style={{ background: colors[grade], transform: `scaleX(${amount * count / maximum})` }} />
                {label(count, names[grade])}
              </div>;
            })}
          </div>}
          {average && credits && <div className="grades-credits" style={{ opacity: reveal(3200) }}>
            {credits} {label(credits)}
          </div>}
        </div>
      </>;
    },
  };
}
