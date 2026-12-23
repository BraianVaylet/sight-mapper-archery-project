import type { NewOp, Outbox, OutboxState } from '@sight-mapper/client';

/** Stable, so a screen that reads it before the queue is there does not draw twice. */
const EMPTY: OutboxState = { ops: [], storageFailed: false, delayed: false };

/**
 * The queue of unsent marks, loaded when the archer comes in: it brings the schemas of the API with
 * it, and the sign-in screen has no use for them (TECNICO §14).
 */
export type PhoneOutbox = Pick<Outbox, 'flush' | 'resolve' | 'close' | 'state' | 'subscribe'> & {
  /** Safe to call on every navigation: it only waits the first time an archer comes in. */
  open(userId: string): Promise<void>;
  add(op: NewOp): Promise<void>;
};

export function createPhoneOutbox(load: () => Promise<Outbox>): PhoneOutbox {
  const listeners = new Set<() => void>();
  let outbox: Outbox | undefined;
  let loading: Promise<Outbox> | undefined;
  let owner: string | undefined;
  let openFor: string | undefined;

  const loaded = () =>
    (loading ??= load().then(
      (made) => {
        outbox = made;
        made.subscribe(() => listeners.forEach((listener) => listener()));
        return made;
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    ));

  /** The queue of whoever is signed in, open. */
  async function ready(): Promise<Outbox> {
    const made = await loaded();
    if (owner !== undefined && openFor !== owner) {
      openFor = owner;
      await made.open(owner);
    }
    return made;
  }

  return {
    async open(userId) {
      if (outbox !== undefined && openFor === userId) return void outbox.flush();
      owner = userId;
      await ready();
    },
    add: async (op) => (await ready()).add(op),
    flush: async () => outbox?.flush(),
    resolve: async (opId, choice) => outbox?.resolve(opId, choice),
    async close() {
      owner = undefined;
      openFor = undefined;
      await outbox?.close();
    },
    state: () => outbox?.state() ?? EMPTY,
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}
