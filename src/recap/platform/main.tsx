import React from 'react';
import { createRoot } from 'react-dom/client';
import { LiveRecap } from './LiveRecap';
import { detectHost } from './bridge';

const root = createRoot(document.getElementById('root')!);
root.render(
  <main className="recap-live" role="status">
    Загружаем итоги…
  </main>,
);
detectHost().then((host) => root.render(<LiveRecap host={host} />));
