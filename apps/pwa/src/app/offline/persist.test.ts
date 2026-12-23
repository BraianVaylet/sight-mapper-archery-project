import 'fake-indexeddb/auto';
import { QueryClient } from '@tanstack/react-query';
import { clear, createStore } from 'idb-keyval';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { browserStore } from './browser.js';
import {
  CACHE_VERSION,
  createOfflineCache,
  MAX_AGE_MS,
  type KeyValueStore,
  type SessionChannel,
} from './persist.js';

const T0 = 1_766_500_000_000;
const marks = ['marks', 'setup-1', 'arrows-1'];
const list = { items: [{ id: 'm1', distanceM: 18 }] };

const phone = (): KeyValueStore => {
  const store = browserStore();
  if (store === undefined) throw new Error('fake-indexeddb is not installed');
  return store;
};

/** One run of the app on that phone. */
function start(
  store: KeyValueStore | undefined = phone(),
  options: { now?: () => number; channel?: SessionChannel; elsewhere?: () => void } = {},
) {
  const client = new QueryClient();
  const offline = createOfflineCache(client, {
    store,
    channel: options.channel,
    now: options.now ?? (() => T0),
    ...(options.elsewhere === undefined ? {} : { onOwnerChangedElsewhere: options.elsewhere }),
  });
  return { client, offline };
}

/** Signs `userId` in, gives them one list of marks and leaves it on the phone. */
async function leaveCopy(userId: string, store = phone()) {
  const app = start(store);
  await app.offline.signedIn(userId);
  app.client.setQueryData(['session'], { user: { id: userId } });
  app.client.setQueryData(marks, list);
  await app.offline.flush();
  return app;
}

beforeEach(() => clear(createStore('sight-mapper', 'data')));
afterEach(() => vi.useRealTimers());

describe('the copy on the phone', () => {
  it('gives the marks and the session to the next run of the app', async () => {
    await leaveCopy('a');
    const next = start();
    await next.offline.restore();
    expect(next.client.getQueryData(marks)).toEqual(list);
    expect(next.client.getQueryData(['session'])).toEqual({ user: { id: 'a' } });
  });

  it('keeps the age of the data, so the app knows it has to ask again', async () => {
    const app = start();
    await app.offline.signedIn('a');
    app.client.setQueryData(marks, list, { updatedAt: T0 - 5000 });
    await app.offline.flush();
    const next = start();
    await next.offline.restore();
    expect(next.client.getQueryState(marks)?.dataUpdatedAt).toBe(T0 - 5000);
  });

  it('writes by itself a moment after the data arrives', async () => {
    const app = start();
    await app.offline.signedIn('a');
    await app.offline.flush();
    app.client.setQueryData(marks, list);
    await vi.waitFor(
      async () => {
        const next = start();
        await next.offline.restore();
        expect(next.client.getQueryData(marks)).toEqual(list);
      },
      { timeout: 4000, interval: 200 },
    );
  });

  it('never stores the trash, a missing session or a query outside the list', async () => {
    const app = start();
    await app.offline.signedIn('a');
    app.client.setQueryData(['setups', 'trash'], { items: [] });
    app.client.setQueryData(['session'], null);
    app.client.setQueryData(['anything'], 1);
    app.client.setQueryData(marks, list);
    await app.offline.flush();
    const copy = await phone().get<{ queries: { key: unknown }[] }>('sm-cache:a');
    expect(copy?.queries.map(({ key }) => key)).toEqual([marks]);
  });

  it('keeps good marks whose last refresh failed', async () => {
    const app = await leaveCopy('a');
    await app.client
      .fetchQuery({ queryKey: marks, queryFn: () => Promise.reject(new Error('x')), retry: false })
      .catch(() => undefined);
    expect(app.client.getQueryState(marks)?.status).toBe('error');
    app.client.setQueryData(['bows'], { items: [] });
    await app.offline.flush();
    const next = start();
    await next.offline.restore();
    expect(next.client.getQueryState(marks)).toMatchObject({ status: 'success', data: list });
  });

  it.each([
    ['too old', { version: CACHE_VERSION, savedAt: T0 - MAX_AGE_MS - 1 }],
    ['from another version', { version: CACHE_VERSION + 1, savedAt: T0 }],
  ])('ignores a copy that is %s', async (_name, head) => {
    await phone().set('sm-owner', 'a');
    await phone().set('sm-cache:a', {
      ...head,
      queries: [{ key: marks, data: list, updatedAt: T0 }],
    });
    const next = start();
    await next.offline.restore();
    expect(next.client.getQueryData(marks)).toBeUndefined();
  });
});

describe('whose copy it is', () => {
  it('leaves nothing on the phone after signing out, even with a write waiting', async () => {
    const app = await leaveCopy('a');
    app.client.setQueryData(marks, { items: [] });
    const writing = app.offline.flush();
    await app.offline.signedOut();
    await writing;
    app.client.setQueryData(marks, list);
    await app.offline.flush();
    expect(await phone().keys()).toEqual([]);
  });

  it('drops the memory and the copy of the previous archer when another one signs in', async () => {
    const app = await leaveCopy('a');
    app.client.setQueryData(['session'], { user: { id: 'b' } });
    const disk = app.offline.signedIn('b');
    // At once: the screen of `b` is about to be drawn.
    expect(app.client.getQueryData(marks)).toBeUndefined();
    expect(app.client.getQueryData(['session'])).toEqual({ user: { id: 'b' } });
    await disk;
    await app.offline.flush();
    expect((await phone().keys()).sort()).toEqual(['sm-cache:b', 'sm-owner']);
  });

  it('keeps everything when the same archer signs in again', async () => {
    const app = await leaveCopy('a');
    await app.offline.signedIn('a');
    expect(app.client.getQueryData(marks)).toEqual(list);
  });

  it('tells the other tabs, and they stop writing', async () => {
    const tabs: ((owner: string | null) => void)[] = [];
    const channel = (): SessionChannel => {
      let mine: ((owner: string | null) => void) | undefined;
      return {
        post: (owner) => tabs.filter((tab) => tab !== mine).forEach((tab) => tab(owner)),
        listen: (onOwner) => {
          mine = onOwner;
          tabs.push(onOwner);
        },
      };
    };
    const elsewhere = vi.fn();
    const other = start(phone(), { channel: channel(), elsewhere });
    await other.offline.signedIn('a');
    const mine = start(phone(), { channel: channel() });
    await mine.offline.signedIn('a');
    expect(elsewhere).not.toHaveBeenCalled();

    await mine.offline.signedOut();
    expect(elsewhere).toHaveBeenCalledOnce();
    other.client.setQueryData(marks, list);
    await other.offline.flush();
    expect(await phone().keys()).toEqual([]);
  });
});

describe('a phone that cannot store', () => {
  it('works as if there were no copy when every call fails', async () => {
    const fail = () => Promise.reject(new Error('blocked'));
    const app = start({ get: fail, set: fail, del: fail, keys: fail });
    await app.offline.restore();
    await app.offline.signedIn('a');
    app.client.setQueryData(marks, list);
    await app.offline.flush();
    await app.offline.signedOut();
    expect(app.client.getQueryData(marks)).toEqual(list);
  });

  it('opens and signs out even if the storage never answers', async () => {
    vi.useFakeTimers();
    const never = () => new Promise<never>(() => undefined);
    const app = start({ get: never, set: never, del: never, keys: never });
    const opened = app.offline.restore();
    await vi.advanceTimersByTimeAsync(1500);
    await opened;
    void app.offline.signedIn('a');
    const out = app.offline.signedOut();
    await vi.advanceTimersByTimeAsync(1500);
    await expect(out).resolves.toBeUndefined();
  });
});
