import type { Snapshot } from '../core/types.ts';
import { buildBook, previewCard, type Book } from './stories.ts';
export { buildBook, previewCard };
export { openingData, visitedBuildings } from './stories.ts';
export type { Book, Page } from './stories.ts';
type Panel = 'read' | 'details' | 'summary' | 'preview';
type Session = { book: Book; index: number; panel: Panel; paused: boolean };
export function openBook(book: Book, saved = false): Session {
  return {
    book,
    index: 0,
    panel: saved || !book.pages.length ? 'summary' : 'read',
    paused: false,
  };
}
export function playback(s: Session) {
  const page = s.book.pages[s.index];
  return {
    page,
    delayMs:
      s.panel === 'read' && !s.paused && page?.seconds
        ? page.seconds * 1000
        : null,
  };
}
export function move(
  s: Session,
  action:
    | 'next'
    | 'previous'
    | 'pause'
    | 'close'
    | 'again'
    | 'details'
    | 'summary'
    | 'preview'
    | 'tick',
): Session {
  if (!s.book.pages.length) return s;
  switch (action) {
    case 'again':
      return openBook(s.book);
    case 'summary':
      return { ...s, panel: 'summary' };
    case 'preview':
      return { ...s, panel: 'preview' };
    case 'close':
      return { ...s, panel: 'read' };
    case 'details':
      return s.book.pages[s.index].details.length
        ? { ...s, panel: 'details' }
        : s;
    case 'pause':
      return s.panel === 'read' ? { ...s, paused: !s.paused } : s;
    case 'tick':
      if (!playback(s).delayMs) return s;
  }
  if (s.panel !== 'read') return s;
  const index = Math.max(
    0,
    Math.min(
      s.book.pages.length - 1,
      s.index + (action === 'previous' ? -1 : 1),
    ),
  );
  return { ...s, index };
}

// No credentials, storage or UI dependencies. Discard the whole instance on profile change.
export function createReader() {
  let current: Snapshot | undefined,
    revision = 0;
  function clear() {
    current = undefined;
    revision++;
  }
  function accept(
    snapshot: Snapshot,
    options?: Parameters<typeof buildBook>[1],
  ) {
    const book = buildBook(snapshot, options);
    if (book.state === 'ready' || book.state === 'empty') current = snapshot;
    return book;
  }
  return {
    clear,
    recalculate(options?: Parameters<typeof buildBook>[1]) {
      revision++;
      return current ? buildBook(current, options) : null;
    },
    preview(keys: string[], selected: string[] = []) {
      return current ? previewCard(current, keys, selected) : [];
    },
    async load(
      fetchSnapshot: (previous?: Snapshot) => Promise<Snapshot>,
      options?: Parameters<typeof buildBook>[1],
      refresh = false,
    ) {
      if (!refresh) clear();
      const id = ++revision,
        last = current;
      const snapshot = await fetchSnapshot(last);
      if (id !== revision) return null;
      if (
        last &&
        (snapshot.scope.profile !== last.scope.profile ||
          snapshot.scope.program !== last.scope.program ||
          snapshot.scope.group !== last.scope.group)
      ) {
        clear();
        throw new Error('accountChanged');
      }
      if (
        last &&
        (last.period.mode !== snapshot.period.mode ||
          last.period.campaign !== snapshot.period.campaign ||
          last.period.bounds.from !== snapshot.period.bounds.from ||
          last.period.bounds.until !== snapshot.period.bounds.until)
      )
        throw new Error('periodChanged');
      return accept(snapshot, options);
    },
  };
}
