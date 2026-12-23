/** Where the phone keeps things: IndexedDB in the browser, a map in the tests. */
export type KeyValueStore = {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<string[]>;
};

/** Runs `work` while nobody else holds `name`, in this tab or in any other. */
export type Lock = <T>(name: string, work: () => Promise<T>) => Promise<T>;

/** One after another inside this tab: all there is where the browser has no Web Locks. */
export function tabLock(): Lock {
  const tails = new Map<string, Promise<unknown>>();
  return (name, work) => {
    const mine = (tails.get(name) ?? Promise.resolve()).then(work);
    tails.set(
      name,
      mine.catch(() => undefined),
    );
    return mine;
  };
}

/** Web Locks: two tabs never send the same op at the same time. */
export function browserLock(): Lock {
  if (typeof navigator === 'undefined' || !('locks' in navigator)) return tabLock();
  return async (name, work) => navigator.locks.request(name, work);
}

/** Some browsers never answer when storage is broken: that is a failure, not a reason to wait. */
export function within<T>(ms: number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('storage did not answer')), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}
