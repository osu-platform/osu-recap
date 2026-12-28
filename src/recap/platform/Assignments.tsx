import React from 'react';
import { assignmentReview, type Choice, type Snapshot } from '../core/index.ts';

export function Assignments({
  data,
  onChange,
}: {
  data: Snapshot;
  onChange: (choices: Choice[]) => void;
}) {
  const review = React.useMemo(() => assignmentReview(data), [data]);
  const listed = new Set(review.suggestions.flatMap((q) => q.slots));
  const extra = review.questions.filter(
    (q) => q.options.length && q.slots.every((s) => !listed.has(s.key)),
  );
  const important = review.suggestions.some((q) => q.important);
  if (!review.suggestions.length && !extra.length && !review.choices.length) return null;
  const buttons = (options: Choice[], selected: number) =>
    options.map((o, i) => {
      const keys = new Set(o.slotKeys);
      const other = review.choices.filter(
        (c) => c.variants !== o.variants || !c.slotKeys?.some((k) => keys.has(k)),
      );
      return (
        <button
          type="button"
          key={i}
          aria-pressed={i === selected}
          onClick={() => onChange([...other, o])}
        >
          {i === selected ? '✓ ' : ''}
          {o.subject} · {o.subgroup ? 'подгруппа ' + o.subgroup : 'без номера'}
        </button>
      );
    });
  return (
    <section>
      <details>
        <summary>{important ? 'Уточнить расписание' : 'Настройки расписания'}</summary>
        <p>
          Подгруппы определены по расписанию, отметкам в корпусах и преподавателям. Можно исправить
          выбор.
        </p>
        {review.suggestions.map((q) => (
          <div key={q.slots[0]} className="question">
            <small>
              {q.options[0].days.from.slice(0, 7)} · {q.options[0].format} ·{' '}
              {
                {
                  attendance: 'по проходам',
                  teacher: 'по преподавателю',
                  choice: 'твой выбор',
                  schedule: 'по расписанию',
                  shared: 'общее время',
                  unknown: q.selected < 0 ? 'общее время занятий' : 'предварительный выбор',
                  conflict: 'несколько ответов',
                }[q.reason]
              }
            </small>
            {buttons(q.options, q.selected)}
          </div>
        ))}
        {extra.map((q) => (
          <div key={q.slots[0].key}>
            <small>{q.slots[0].start.slice(0, 10)}</small>
            {buttons(q.options, -1)}
          </div>
        ))}
        {review.choices.length > 0 && (
          <button type="button" onClick={() => onChange([])}>
            Сбросить мой выбор
          </button>
        )}
      </details>
      {important && (
        <small>
          Есть несколько вариантов занятий. Можно уточнить подгруппу или сразу смотреть истории.
        </small>
      )}
    </section>
  );
}
