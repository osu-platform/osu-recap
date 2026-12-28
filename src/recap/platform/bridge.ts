import type { Host } from './clients.ts';

type SDK<K> = Extract<Host, { kind: K }> extends { sdk: infer S } ? S : never;
type ClientWindow = Window & { Telegram?: { WebApp?: SDK<'telegram'> }; WebApp?: SDK<'max'> };

// Launch parameters select the bridge only. They never authenticate an OGU user.
export function platform(search: string, hash: string) {
  for (const raw of [hash.slice(1), search]) {
    const params = new URLSearchParams(raw);
    if (
      params.has('tgWebAppPlatform') ||
      params.has('tgWebAppData') ||
      params.has('tgWebAppVersion')
    )
      return 'telegram';
    if (params.has('WebAppPlatform') || params.has('WebAppData') || params.has('WebAppVersion'))
      return 'max';
  }
  return 'browser';
}

export async function detectHost(): Promise<Host> {
  const w = window as ClientWindow;
  const kind = platform(location.search, location.hash);
  const browser = { kind: 'browser' } as const;
  if (kind === 'browser') return browser;
  const telegram = kind === 'telegram';
  if (!(telegram ? w.Telegram?.WebApp : w.WebApp)) {
    await new Promise<void>((resolve) => {
      const script = document.createElement('script');
      const finish = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      script.onload = script.onerror = finish;
      script.src = telegram
        ? 'https://telegram.org/js/telegram-web-app.js?65'
        : 'https://st.max.ru/js/max-web-app.js';
      document.head.append(script);
    });
  }
  if (telegram && w.Telegram?.WebApp) return { kind, sdk: w.Telegram.WebApp };
  if (kind === 'max' && w.WebApp) return { kind, sdk: w.WebApp };
  return browser;
}

function attempt(fn: () => void) {
  try {
    void Promise.resolve(fn()).catch(() => {});
  } catch {
    /* Older clients may expose unsupported methods. */
  }
}

export function bindHost(
  host: Host | undefined,
  back: (() => void) | null,
  pause: (value: boolean) => void,
) {
  if (!host || host.kind === 'browser' || host.kind === 'vk') return;
  const sdk = host.sdk;
  const tg = host.kind === 'telegram' ? host.sdk : undefined;
  const root = document.documentElement.style;
  const sides = ['top', 'right', 'bottom', 'left'] as const;
  let live = true;
  let revision = 0;
  const update = () => {
    if (!live) return;
    if (tg) {
      for (const side of sides) {
        const px = (tg.safeAreaInset?.[side] || 0) + (tg.contentSafeAreaInset?.[side] || 0);
        root.setProperty(
          '--recap-' + side,
          'max(env(safe-area-inset-' + side + ', 0px), ' + px + 'px)',
        );
      }
      if (tg.viewportStableHeight)
        root.setProperty('--recap-height', tg.viewportStableHeight + 'px');
    } else if (host.kind === 'max') {
      const id = ++revision;
      host.sdk
        .getViewportSize?.()
        .then(({ height }) => {
          if (live && id === revision && height > 0)
            root.setProperty('--recap-height', height + 'px');
        })
        .catch(() => {});
    }
  };
  const events = {
    safeAreaChanged: update,
    contentSafeAreaChanged: update,
    viewportChanged: update,
    fullscreenChanged: update,
    fullscreenFailed: update,
    activated: () => pause(false),
    deactivated: () => pause(true),
  };
  attempt(update);
  window.addEventListener('resize', update);
  for (const [event, fn] of Object.entries(events)) attempt(() => tg?.onEvent?.(event, fn));
  if (back) {
    attempt(() => sdk.BackButton?.onClick(back));
    attempt(() => sdk.BackButton?.show());
    attempt(() => sdk.disableVerticalSwipes?.());
    pause(tg?.isActive === false);
  }
  return () => {
    live = false;
    window.removeEventListener('resize', update);
    for (const [event, fn] of Object.entries(events)) attempt(() => tg?.offEvent?.(event, fn));
    for (const side of [...sides, 'height']) root.removeProperty('--recap-' + side);
    if (back) {
      attempt(() => sdk.BackButton?.offClick(back));
      attempt(() => sdk.BackButton?.hide());
      attempt(() => sdk.enableVerticalSwipes?.());
    }
  };
}
