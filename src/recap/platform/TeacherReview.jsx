import React, { useEffect, useMemo, useState } from "react";
import { teacherReview } from "../opening/teachers.js";
import { answerSheet, setTabAnswers, tabAnswers } from "./teacherAnswers.ts";
import "./teacherReview.css";

export function hasTeacherQuestions(snapshot) {
  return teacherReview(snapshot).questions.length > 0;
}

export function TeacherReview({ snapshot, children, forceEdit = false, session }) {
  const review = useMemo(() => teacherReview(snapshot), [snapshot]);
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!review.questions.length) return;
    let active = true;
    const saved = session ? session.teacherAnswers(snapshot) : tabAnswers();
    answerSheet(snapshot, review.questions, saved).catch(() => ({
      answers: new Map(), pending: new Set(review.questions.map(q => q.key)),
    })).then(sheet => {
      if (!active) return;
      const visible = review.questions.filter(q => forceEdit || sheet.pending.has(q.key));
      setState({ review, forceEdit, sheet, visible, answers: sheet.answers,
        resolved: visible.length ? null : review.resolve(sheet.answers) });
    });
    return () => { active = false; };
  }, [review, snapshot, forceEdit, session]);
  if (!review.questions.length) return children(snapshot);
  if (state?.review !== review || state.forceEdit !== forceEdit || state.busy)
    return <p role="status">Открываем итоги…</p>;
  if (state.resolved) return children(state.resolved);
  const { answers, sheet, visible } = state;

  function choose(key, index) {
    const next = new Map(answers);
    if (next.get(key) === index) next.delete(key);
    else next.set(key, index);
    setState({ ...state, answers: next });
  }
  async function start(skip) {
    const next = new Map(answers);
    if (skip) for (const q of visible) next.delete(q.key);
    setState({ ...state, busy: true });
    if (sheet.encode) {
      const values = sheet.encode(next);
      if (session) await session.rememberTeachers(snapshot, values).catch(() => {});
      else setTabAnswers(values);
    }
    setState(current => current?.review === review ?
      { ...state, resolved: review.resolve(next) } : current);
  }
  return <main className="recap-live teacher-review">
    <div className="teacher-review-sheet">
      <h1>Кто у тебя вёл?</h1>
      <p>В расписании несколько преподавателей. Кого учесть в твоих итогах?</p>
      {visible.map(({ key, subject, detail, labels }) =>
        <fieldset key={key}>
          <legend>{subject}<small>{detail}</small></legend>
          {labels.map((label, index) =>
            <button type="button" key={index} aria-pressed={answers.get(key) === index}
              onClick={() => choose(key, index)}>{label}</button>)}
        </fieldset>)}
      <p>Можно пропустить. Все пары останутся, а в рейтинге покажем только подтверждённые места.</p>
      <button className="primary" type="button" onClick={() => start(false)}>Смотреть итоги</button>
      <button type="button" onClick={() => start(true)}>Пропустить всё</button>
    </div>
  </main>;
}
