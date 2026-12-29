export type RecapEvent = 'open' | 'share' | 'finish';
type Identity = { platform: 'browser'; browserId: string } |
  { platform: 'telegram' | 'max'; initData: string };
export type Payload = Identity & { eventId: string } & (
  { event: 'open' | 'share' } | { event: 'finish'; openId: string }
);
const browserKey = 'osu-recap-browser-id';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function browserIdentity(storage: Pick<Storage, 'getItem' | 'setItem'>) {
  let browserId = storage.getItem(browserKey);
  if (!browserId || !uuid.test(browserId)) {
    browserId = crypto.randomUUID();
    storage.setItem(browserKey, browserId);
  }
  return { platform: 'browser', browserId } as const;
}

export function sender(identify: () => Identity | undefined, deliver: (body: Payload) => Promise<void>) {
  let identity: Identity | undefined;
  // Keep the launch reference in this document, never in shared storage.
  let opening: { id: string; pending: Promise<void> } | undefined;
  return async (event: RecapEvent) => {
    identity ??= identify();
    if (!identity) return;
    const { platform } = identity;
    const actor = platform === 'browser'
      ? uuid.test(identity.browserId) && { platform, browserId: identity.browserId }
      : (platform === 'telegram' || platform === 'max') && identity.initData?.trim() &&
        { platform, initData: identity.initData };
    if (!actor) return;
    const eventId = crypto.randomUUID();
    if (event === 'finish') {
      if (!opening) return;
      const { id: openId, pending } = opening;
      // Give open a head start even on a quick skip. A lost response does not
      // imply a lost write, so still send finish once, with its exact reference.
      await new Promise<void>(resolve => {
        const timer = setTimeout(resolve, 1500);
        const done = () => { clearTimeout(timer); resolve(); };
        pending.then(done, done);
      });
      return deliver({ event, eventId, openId, ...actor });
    }
    const pending = deliver({ event, eventId, ...actor });
    if (event === 'open') opening = { id: eventId, pending };
    return pending;
  };
}

// One instance per document, independent of player remounts and replay.
export function createEvents() {
  let send: ((event: RecapEvent) => Promise<void>) | undefined;
  let finished = false;

  function queue(event: RecapEvent) {
    const deliver = send;
    if (deliver) void Promise.resolve().then(() => deliver(event)).catch(() => {});
  }

  return {
    start(deliver: (event: RecapEvent) => Promise<void>) {
      if (send) return;
      send = deliver;
      queue('open');
    },
    share() {
      queue('share');
    },
    finish() {
      if (!send || finished) return;
      finished = true;
      queue('finish');
    },
  };
}

export const events = createEvents();
