type Controls = {
  BackButton?: {
    show(): void;
    hide(): void;
    onClick(fn: () => void): void;
    offClick(fn: () => void): void;
  };
  disableVerticalSwipes?(): void;
  enableVerticalSwipes?(): void;
};
type Insets = Partial<Record<'top' | 'bottom' | 'left' | 'right', number>>;
type Telegram = Controls & {
  platform?: string;
  safeAreaInset?: Insets;
  contentSafeAreaInset?: Insets;
  viewportStableHeight?: number;
  isActive?: boolean;
  isFullscreen?: boolean;
  onEvent?(name: string, fn: () => void): void;
  offEvent?(name: string, fn: () => void): void;
  ready(): void;
  expand(): void;
  isVersionAtLeast(v: string): boolean;
  requestFullscreen?(): void;
  shareToStory?(url: string): void;
  shareMessage?(id: string, done: (sent: boolean) => void): void;
  openTelegramLink?(url: string): void;
};
type Max = Controls & {
  ready?(): void;
  getViewportSize?(): Promise<{ width: number; height: number }>;
  shareMaxContent?(
    params: { link: string } | { mid: string; chatType: string },
  ): Promise<{ status: string }>;
  shareContent?(params: { link: string }): Promise<{ status: string }>;
};
type VK = {
  send(method: string, params?: Record<string, unknown>): Promise<unknown>;
  supportsAsync(method: string): Promise<boolean>;
};
export type Host =
  | { kind: 'browser' }
  | { kind: 'telegram'; sdk: Telegram }
  | { kind: 'max'; sdk: Max }
  | { kind: 'vk'; sdk: VK };
function https(url: string) {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.username || u.password) throw Error('invalidURL');
  return u.href;
}
function bounded<T>(p: Promise<T>, ms = 2500) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('timeout')), ms);
    p.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
export async function connect(host: Host = { kind: 'browser' }) {
  let vkLink = false,
    vkStory = false;
  try {
    if (host.kind === 'max') host.sdk.ready?.();
    if (host.kind === 'telegram') {
      host.sdk.ready();
    }
    if (host.kind === 'vk') {
      const sdk = host.sdk;
      await bounded(sdk.send('VKWebAppInit'));
      [vkLink, vkStory] = await bounded(
        Promise.all(['VKWebAppShare', 'VKWebAppShowStoryBox'].map((m) => sdk.supportsAsync(m))),
      );
    }
  } catch {
    host = { kind: 'browser' };
  }
  const tg = host.kind === 'telegram' ? host.sdk : undefined;
  const max = host.kind === 'max' ? host.sdk : undefined;
  const vk = host.kind === 'vk' ? host.sdk : undefined;
  const supports = (version: string) => {
    try {
      return !!tg?.isVersionAtLeast(version);
    } catch {
      return false;
    }
  };
  if (tg && ['android', 'android_x', 'ios'].includes(tg.platform ?? '')) {
    try {
      tg.expand();
      if (!tg.isFullscreen && supports('8.0')) tg.requestFullscreen?.();
    } catch {
      // Unsupported native controls must not break sign-in or use browser fullscreen.
    }
  }
  return {
    kind: host.kind,
    story: vkStory ? 'base64' : supports('7.8') && tg?.shareToStory ? 'https' : null,
    async viewport() {
      if (max?.getViewportSize)
        try {
          return await bounded(max.getViewportSize());
        } catch {}
      return { width: window.innerWidth, height: window.innerHeight };
    },
    async fullscreen() {
      if (supports('8.0') && tg?.requestFullscreen) {
        if (!tg.isFullscreen) tg.requestFullscreen();
        return 'requested';
      }
      if (!document.fullscreenEnabled) return 'unsupported';
      await document.documentElement.requestFullscreen();
      return 'opened';
    },
    async sharePrepared(message: { telegramId: string } | { mid: string; chatType: string }) {
      if ('telegramId' in message && supports('8.0') && tg?.shareMessage) {
        const send = tg.shareMessage.bind(tg);
        return bounded(
          new Promise<string>((resolve) =>
            send(message.telegramId, (ok) => resolve(ok ? 'shared' : 'cancelled')),
          ),
          60000,
        );
      }
      if ('mid' in message && max?.shareMaxContent) {
        return (
          await bounded(
            max.shareMaxContent({ mid: message.mid, chatType: message.chatType }),
            60000,
          )
        ).status;
      }
      throw Error('unsupported');
    },
    async shareLink(link: string) {
      link = https(link);
      try {
        if (tg?.openTelegramLink)
          return tg.openTelegramLink('https://t.me/share/url?url=' + encodeURIComponent(link));
        if (max?.shareMaxContent) return await bounded(max.shareMaxContent({ link }), 60000);
        if (max?.shareContent) return await bounded(max.shareContent({ link }), 60000);
        if (vkLink && vk) return await bounded(vk.send('VKWebAppShare', { link }), 60000);
        if (navigator.share) return await navigator.share({ url: link });
        await navigator.clipboard.writeText(link);
        return 'copied';
      } catch (e) {
        return e instanceof Error && e.name === 'AbortError' ? 'cancelled' : 'manual';
      }
    },
    async postStory(image: { base64: string } | { url: string }) {
      if ('base64' in image && vk && vkStory)
        return bounded(
          vk.send('VKWebAppShowStoryBox', { background_type: 'image', blob: image.base64 }),
          60000,
        );
      if ('url' in image && supports('7.8') && tg?.shareToStory)
        return tg.shareToStory(https(image.url));
      throw Error('unsupported');
    },
    async shareFile(file: File) {
      if (file.type !== 'image/png') throw Error('format');
      const content = { files: [file] };
      try {
        if (navigator.share && navigator.canShare?.(content)) {
          await navigator.share(content);
          return 'shared';
        }
      } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return 'cancelled';
      }
      return host.kind === 'browser' ? 'download' : 'preview';
    },
    download(file: File) {
      if (host.kind !== 'browser' || file.type !== 'image/png') throw Error('unsupported');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file);
      a.download = 'ogu-2026.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    },
  };
}
