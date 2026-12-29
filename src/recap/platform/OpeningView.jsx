import React, { lazy, Suspense } from 'react';

const loadOpening = () =>
  lazy(() => import('../opening/Opening.jsx').then(({ Opening }) => ({ default: Opening })));

export function OpeningView({ snapshot, demo = false, paused, onClose }) {
  return (
    <PlayerBoundary onClose={onClose}>
      <LazyPlayer snapshot={snapshot} paused={paused} demo={demo} onClose={onClose} />
    </PlayerBoundary>
  );
}

class PlayerBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="recap-live campus-error">
        <p role="alert">Не удалось открыть истории. Проверьте соединение и попробуйте снова.</p>
        <button onClick={this.props.onClose}>Вернуться к итогам</button>
      </main>
    );
  }
}

function LazyPlayer({ snapshot, paused, demo, onClose }) {
  const [Opening] = React.useState(loadOpening);
  return (
    <Suspense fallback={<p className="campus-wait" role="status">Открываем истории…</p>}>
      <Opening paused={paused} snapshot={snapshot} demo={demo} onClose={onClose} />
    </Suspense>
  );
}
