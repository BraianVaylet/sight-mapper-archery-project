import type { OutboxOp, OutboxState } from '@sight-mapper/client';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { useOnline } from './connection.js';
import type { PhoneOutbox } from './outbox.js';
import type { OfflineCache } from './persist.js';

type Phone = {
  /** The copy of what the server last said. */
  offline: OfflineCache;
  /** What the archer did and the server has not confirmed. */
  outbox: PhoneOutbox;
};
const PhoneContext = createContext<Phone | null>(null);

/** What lives on the phone (ADR-014), injectable like the HTTP clients. */
export function PhoneProvider({ offline, outbox, children }: Phone & { children: ReactNode }) {
  return <PhoneContext.Provider value={{ offline, outbox }}>{children}</PhoneContext.Provider>;
}

export function usePhone(): Phone {
  const phone = useContext(PhoneContext);
  if (phone === null) throw new Error('usePhone needs a <PhoneProvider> above it');
  return phone;
}

export function useOutboxState(): OutboxState {
  const { outbox } = usePhone();
  return useSyncExternalStore(outbox.subscribe, outbox.state);
}

export type Unsent = {
  /** How many marks (and windages) are not on the server. */
  count: number;
  /**
   * They are staying a while: no signal, or a try that failed. A save with good signal takes an
   * instant and says nothing.
   */
  stuck: boolean;
  /** Refused: the archer has to decide. */
  blocked: readonly OutboxOp[];
  storageFailed: boolean;
};

export function useUnsent(): Unsent {
  const { ops, storageFailed } = useOutboxState();
  const online = useOnline();
  const blocked = ops.filter((op) => op.status === 'blocked');
  const waiting = ops.filter((op) => op.status !== 'blocked');
  return {
    count: new Set(waiting.map((op) => op.entityId)).size,
    stuck:
      waiting.length > 0 &&
      (!online || waiting.some((op) => op.status === 'pending' && op.attempts > 0)),
    blocked,
    storageFailed: storageFailed && ops.length > 0,
  };
}
