import type { KeyValueStore } from '@sight-mapper/client';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { nowMs } from '../device-time.js';

/**
 * Raise it when a stored schema changes, not with every release: updating the app must not leave
 * the archer without marks on the range (ADR-014).
 */
export const CACHE_VERSION = 1;
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const COPY_PREFIX = 'sm-cache:';
/** Whose copy to open before the server can say who is signed in. */
const OWNER_KEY = 'sm-owner';
const WRITE_DELAY_MS = 1000;
/** Some browsers never answer when storage is broken: nobody waits for it longer than this. */
const STORAGE_WAIT_MS = 1500;

function atMost<T>(work: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const gaveUp = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), STORAGE_WAIT_MS);
  });
  return Promise.race([work, gaveUp]).finally(() => clearTimeout(timer));
}

/** What stays on the phone (F4-01): nothing outside this list is ever stored. */
const STORED = new Set(['session', 'me', 'setups', 'marks', 'bows', 'sights', 'arrow-sets']);
const isStored = (key: QueryKey) => STORED.has(String(key[0])) && key[1] !== 'trash';

export type { KeyValueStore };

/** The other tabs of the app: they learn who signed in, or that nobody is (`null`). */
export type SessionChannel = {
  post(owner: string | null): void;
  listen(onOwner: (owner: string | null) => void): void;
};

type StoredQuery = { key: QueryKey; data: unknown; updatedAt: number };
type Copy = { version: number; savedAt: number; queries: StoredQuery[] };

export type OfflineCache = {
  /** Fills the QueryClient with the last archer's copy; resolves even if storage is broken. */
  restore(): Promise<void>;
  /**
   * The server named the archer: another one's memory is dropped at once, before the first `await`,
   * and their copy right after. The promise is for the disk; nobody has to wait for it.
   */
  signedIn(userId: string): Promise<void>;
  /** Stops writing, then erases: a late write must not bring the data back. */
  signedOut(): Promise<void>;
  /**
   * Writes what is waiting now: the app is going to the background and may not come back. A storage
   * that never answers holds nobody.
   */
  flush(): Promise<void>;
};

type Options = {
  store: KeyValueStore | undefined;
  channel?: SessionChannel | undefined;
  /** Another tab changed who is signed in: this one's memory belongs to nobody. */
  onOwnerChangedElsewhere?: () => void;
  now?: () => number;
};

/**
 * The copy of the Query cache on the phone (ADR-014): one entry per archer with what the server
 * last said. It never holds anything the server has not confirmed; that is the queue's job.
 */
export function createOfflineCache(
  client: QueryClient,
  { store, channel, onOwnerChangedElsewhere, now = nowMs }: Options,
): OfflineCache {
  let owner: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let restored: Promise<void> | undefined;
  /** Storage calls run one after another, so an erase always lands after the write before it. */
  let last: Promise<void> = Promise.resolve();

  // A full or blocked storage costs the copy, never the app: it goes on with what is in memory.
  const run = (work: () => Promise<void>): Promise<void> => {
    last = last.then(work).catch(() => undefined);
    return last;
  };

  const snapshot = (): Copy => ({
    version: CACHE_VERSION,
    savedAt: now(),
    queries: client
      .getQueryCache()
      .getAll()
      // By the data, not by the status: a failed refresh leaves an error next to good marks.
      .filter(({ queryKey, state }) => isStored(queryKey) && state.data != null)
      .map(({ queryKey, state }) => ({
        key: queryKey,
        data: state.data,
        updatedAt: state.dataUpdatedAt,
      })),
  });

  const write = () => {
    clearTimeout(timer);
    timer = undefined;
    const userId = owner;
    if (store === undefined || userId === undefined) return Promise.resolve();
    return run(async () => {
      // Asked again when its turn comes: the archer may have signed out meanwhile.
      if (owner === userId) await store.set(COPY_PREFIX + userId, snapshot());
    });
  };

  const eraseCopies = async (keep?: string) => {
    if (store === undefined) return;
    for (const key of await store.keys()) {
      if (key.startsWith(COPY_PREFIX) && key !== keep) await store.del(key);
    }
  };

  const stop = () => {
    owner = undefined;
    clearTimeout(timer);
    timer = undefined;
  };

  client.getQueryCache().subscribe((event) => {
    if (owner === undefined || timer !== undefined) return;
    if (event.type !== 'updated' || !['success', 'setState'].includes(event.action.type)) return;
    if (isStored(event.query.queryKey)) timer = setTimeout(() => void write(), WRITE_DELAY_MS);
  });

  channel?.listen((next) => {
    if (owner === undefined || owner === next) return;
    stop();
    onOwnerChangedElsewhere?.();
  });

  async function load() {
    if (store === undefined) return;
    const userId = await store.get<string>(OWNER_KEY);
    if (userId === undefined) return;
    const copy = await store.get<Copy>(COPY_PREFIX + userId);
    if (copy === undefined || copy.version !== CACHE_VERSION) return;
    if (now() - copy.savedAt > MAX_AGE_MS) return;
    return { userId, copy };
  }

  return {
    restore() {
      restored ??= (async () => {
        const found = await atMost(load().catch(() => undefined));
        if (found === undefined) return;
        for (const { key, data, updatedAt } of found.copy.queries) {
          client.setQueryData(key, data, { updatedAt });
          // Shown at once and asked again, however recent: a change of a moment ago, here or on
          // another device, may not be in the copy.
          client.getQueryCache().find({ queryKey: key, exact: true })?.invalidate();
        }
        owner = found.userId;
      })();
      return restored;
    },

    async signedIn(userId) {
      if (owner === userId) return;
      if (owner !== undefined) {
        stop();
        client.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'session' });
      }
      owner = userId;
      channel?.post(userId);
      if (store !== undefined) {
        await run(async () => {
          await eraseCopies(COPY_PREFIX + userId);
          await store.set(OWNER_KEY, userId);
        });
      }
      void write();
    },

    async signedOut() {
      stop();
      channel?.post(null);
      await atMost(
        run(async () => {
          await eraseCopies();
          await store?.del(OWNER_KEY);
        }),
      );
    },

    flush: () => atMost(timer === undefined ? last : write()),
  };
}
