import { v7 as uuidv7 } from 'uuid';
import type { HttpClient } from '../http.js';
import { enqueue, markSending, nextToSend, resolveOp, settle } from './queue.js';
import { sendOp, type ServerCopy } from './send.js';
import { tabLock, within, type KeyValueStore, type Lock } from './storage.js';
import type { Choice, NewOp, OutboxOp } from './types.js';

export const OUTBOX_PREFIX = 'sm-outbox:';
/** How long to wait after each failure in a row; the last one repeats. */
export const RETRY_AFTER_MS = [5_000, 30_000, 120_000, 300_000] as const;
const STORAGE_WAIT_MS = 1500;

export type OutboxState = {
  ops: readonly OutboxOp[];
  /** The phone could not store the last change: it goes out, but closing the app loses it. */
  storageFailed: boolean;
  /** The last try did not get through, whatever the phone says about its signal. */
  delayed: boolean;
};

export type Outbox = {
  /** Loads the queue of the archer who is signed in. Nobody else's is read, shown or sent. */
  open(userId: string): Promise<void>;
  /** Resolves when the op is on the phone, not when the server has it. */
  add(op: NewOp): Promise<void>;
  /** Sends what waits, in order. Safe to call at any time and from any tab. */
  flush(): Promise<void>;
  /** What to do with a refused op. */
  resolve(opId: string, choice: Choice): Promise<void>;
  /** Signing out: erases the queue of the archer and stops. */
  close(): Promise<void>;
  state(): OutboxState;
  subscribe(onChange: () => void): () => void;
};

export type OutboxOptions = {
  http: HttpClient;
  store?: KeyValueStore | undefined;
  /** Who the server says is signed in, asked before sending; `null` for nobody. */
  currentUserId: () => Promise<string | null>;
  nowIso: () => string;
  lock?: Lock;
  isOnline?: () => boolean;
  /** `false` holds everything on the phone: this version of the app is too old to send. */
  canSend?: () => boolean | Promise<boolean>;
  /** The server took an op. Awaited before the op leaves the queue, so nothing blinks. */
  onApplied?: (op: OutboxOp, copy: ServerCopy | undefined) => Promise<void> | void;
  /** The server refused an op, often because it knows something this phone does not. */
  onRefused?: (op: OutboxOp) => void;
};

const EMPTY: OutboxState = { ops: [], storageFailed: false, delayed: false };

/** The queue on the phone and its only way out (ADR-014, F4-03). */
export function createOutbox({
  http,
  store,
  currentUserId,
  nowIso,
  lock = tabLock(),
  isOnline = () => true,
  canSend = () => true,
  onApplied,
  onRefused,
}: OutboxOptions): Outbox {
  let owner: string | undefined;
  let state = EMPTY;
  let running: { userId: string; done: Promise<void> } | undefined;
  let again = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  const show = (next: OutboxState) => {
    state = next;
    for (const listener of listeners) listener();
  };

  /** The queue as the phone has it: another tab may have changed it since. */
  async function read(userId: string): Promise<readonly OutboxOp[]> {
    // After a failed write the phone is behind: what is in memory is the truth.
    if (store === undefined || state.storageFailed) return state.ops;
    try {
      const get = store.get<OutboxOp[]>(OUTBOX_PREFIX + userId);
      return (await within(STORAGE_WAIT_MS, get)) ?? [];
    } catch {
      return state.ops;
    }
  }

  /** The only way the queue changes: read, change and write with nobody in between. */
  function change(userId: string, by: (ops: readonly OutboxOp[]) => OutboxOp[]): Promise<void> {
    return lock(`sm-outbox-write:${userId}`, async () => {
      if (owner !== userId) return;
      const ops = by(await read(userId));
      let storageFailed = false;
      if (store !== undefined) {
        const key = OUTBOX_PREFIX + userId;
        const write = ops.length === 0 ? store.del(key) : store.set(key, ops);
        storageFailed = await within(STORAGE_WAIT_MS, write).then(
          () => false,
          () => true,
        );
      }
      // Signed out while it was being written: `close` erases it after this lock.
      if (owner === userId) show({ ...state, ops, storageFailed });
    });
  }

  /** Shows what the phone has: another tab may have sent or added something. */
  function sync(userId: string): Promise<void> {
    return lock(`sm-outbox-write:${userId}`, async () => {
      const ops = await read(userId);
      if (owner === userId && JSON.stringify(ops) !== JSON.stringify(state.ops)) {
        show({ ...state, ops });
      }
    });
  }

  function later(askedMs: number | undefined) {
    const step = RETRY_AFTER_MS[Math.min(failures, RETRY_AFTER_MS.length - 1)] ?? 0;
    failures += 1;
    if (!state.delayed) show({ ...state, delayed: true });
    clearTimeout(timer);
    timer = setTimeout(() => void flush(), Math.max(step, askedMs ?? 0));
  }

  /** Sends one op. `false`: there is nothing more to do for now. */
  async function step(userId: string): Promise<boolean> {
    await sync(userId);
    if (nextToSend(state.ops) === undefined || owner !== userId || !isOnline()) return false;

    try {
      // The cookie decides whose marks these become: it has to be the one who wrote them.
      if ((await currentUserId()) !== userId || owner !== userId) return false;
      if (!(await canSend())) return false;
    } catch {
      later(undefined);
      return false;
    }

    // Read again under the lock: the archer may have folded or deleted it meanwhile.
    let sending: OutboxOp | undefined;
    await change(userId, (ops) => {
      const next = nextToSend(ops);
      if (next === undefined) return [...ops];
      const marked = markSending(ops, next.opId);
      sending = marked.find((other) => other.opId === next.opId);
      return marked;
    });
    if (sending === undefined) return false;
    const { opId } = sending;

    const { result, copy, retryAfterMs } = await sendOp(http, sending);
    if (result.kind === 'applied' && owner === userId) await onApplied?.(sending, copy);
    await change(userId, (ops) =>
      settle(ops, opId, result.kind === 'signedOut' ? { kind: 'retry' } : result),
    );
    if (result.kind === 'signedOut') return false;
    if (result.kind === 'blocked') onRefused?.(sending);
    if (result.kind === 'retry') {
      later(retryAfterMs);
      return false;
    }
    failures = 0;
    if (state.delayed) show({ ...state, delayed: false });
    return owner === userId;
  }

  function flush(): Promise<void> {
    const userId = owner;
    if (userId === undefined) return Promise.resolve();
    clearTimeout(timer);
    if (running !== undefined) {
      // The last request of the previous archer is still on its way: theirs first.
      if (running.userId !== userId) return running.done.then(flush);
      again = true;
      return running.done;
    }
    const done = lock(`sm-outbox-send:${userId}`, async () => {
      do {
        again = false;
        while (await step(userId));
      } while (again && owner === userId);
    })
      .catch(() => later(undefined))
      .finally(() => {
        running = undefined;
      });
    running = { userId, done };
    return done;
  }

  return {
    async open(userId) {
      if (owner !== userId) {
        clearTimeout(timer);
        failures = 0;
        owner = userId;
        show(EMPTY);
      }
      await sync(userId);
      void flush();
    },

    async add(op) {
      const userId = owner;
      if (userId === undefined) throw new Error('the outbox is closed');
      const added: OutboxOp = {
        ...op,
        opId: uuidv7(),
        userId,
        createdAt: nowIso(),
        status: 'pending',
        attempts: 0,
      };
      await change(userId, (ops) => enqueue(ops, added));
      void flush();
    },

    flush,

    async resolve(opId, choice) {
      const userId = owner;
      if (userId === undefined) return;
      await change(userId, (ops) => resolveOp(ops, opId, choice, uuidv7));
      void flush();
    },

    async close() {
      const userId = owner;
      clearTimeout(timer);
      failures = 0;
      owner = undefined;
      show(EMPTY);
      if (userId === undefined || store === undefined) return;
      await lock(`sm-outbox-write:${userId}`, () =>
        within(STORAGE_WAIT_MS, store.del(OUTBOX_PREFIX + userId)).catch(() => undefined),
      );
    },

    state: () => state,

    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
  };
}
