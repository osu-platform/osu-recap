import React from 'react';
import { createRoot } from 'react-dom/client';
import { LiveRecap } from './LiveRecap';
import { detectHost, platform } from './bridge';
import { events } from './events';
import { eventTransport } from './eventTransport';

declare const __RECAP_EVENTS_URL__: string;

const root = createRoot(document.getElementById('root')!);
root.render(
  <main className="recap-live" role="status">
    Загружаем итоги…
  </main>,
);
const endpoint = typeof __RECAP_EVENTS_URL__ === 'string' ? __RECAP_EVENTS_URL__ : '';
// Preserve the launch type before SDK initialization can consume the fragment.
const launch = endpoint && platform(location.search, location.hash);
detectHost().then((host) => {
  root.render(<LiveRecap host={host} />);
  if (endpoint) {
    const send = eventTransport(endpoint, host, launch, window);
    if (send) events.start(send);
  }
});
