import type { Host } from './clients.ts';
import { browserIdentity, sender } from './events.ts';

export const gateway = 'https://d5dmtvkodkq0ehu6jko7.pzzsjmlr.apigw.yandexcloud.net/events';

type Environment = Pick<Window, 'fetch' | 'localStorage' | 'location'>;

export function eventTransport(url: string, host: Host, launch: string, env: Environment) {
  if (url !== gateway || launch !== host.kind || host.kind === 'vk') return;
  const { origin, pathname, search } = env.location;
  if (origin !== 'https://osu-platform.github.io' || !/^\/osu-recap\/(index\.html)?$/.test(pathname)) return;
  const params = new URLSearchParams(search);
  if (['preview', 'demo', 'test', 'opening'].some(key => params.has(key))) return;

  return sender(() => {
    if (host.kind === 'browser') return browserIdentity(env.localStorage);
    const { initData } = host.sdk as { initData?: string };
    if (typeof initData === 'string' && initData.trim()) return { platform: host.kind, initData };
  }, async body => {
    await env.fetch(gateway, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      keepalive: true,
    });
  });
}
