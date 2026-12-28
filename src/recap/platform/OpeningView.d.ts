import type { ReactElement } from 'react';
import type { Snapshot } from '../core/types.ts';

export function OpeningView(props: {
  snapshot: Snapshot;
  paused?: boolean;
  demo?: boolean;
  onClose: () => void;
}): ReactElement;
