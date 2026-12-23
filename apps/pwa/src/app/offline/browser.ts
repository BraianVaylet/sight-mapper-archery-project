import { createStore, del, get, keys, set } from 'idb-keyval';
import type { KeyValueStore, SessionChannel } from './persist.js';

/** IndexedDB through `idb-keyval`; `undefined` where the browser has none. */
export function browserStore(): KeyValueStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  const db = createStore('sight-mapper', 'data');
  return {
    get: (key) => get(key, db),
    set: (key, value) => set(key, value, db),
    del: (key) => del(key, db),
    keys: async () => (await keys(db)).map(String),
  };
}

export function browserChannel(): SessionChannel | undefined {
  if (typeof BroadcastChannel === 'undefined') return undefined;
  const channel = new BroadcastChannel('sm-session');
  return {
    post: (owner) => channel.postMessage(owner),
    listen: (onOwner) => {
      channel.onmessage = (event: MessageEvent<string | null>) => onOwner(event.data);
    },
  };
}

let asked = false;

/**
 * Asks the browser not to evict the data of the app when space runs low. Once, and after the first
 * mark is saved: some browsers ask the archer, and by then there is something worth keeping.
 */
export function keepStorage(): void {
  if (asked || typeof navigator === 'undefined' || navigator.storage?.persist === undefined) return;
  asked = true;
  void navigator.storage.persist().catch(() => undefined);
}
