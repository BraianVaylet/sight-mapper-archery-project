import type { Mark } from '@sight-mapper/schemas';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiErrorInit } from '../api-error.js';
import type { HttpClient, RequestOptions } from '../http.js';
import { applyToMarks } from './overlay.js';
import { createOutbox, RETRY_AFTER_MS, type OutboxOptions } from './outbox.js';
import { tabLock, type KeyValueStore } from './storage.js';
import type { NewOp, Values } from './types.js';

const AT = '2026-12-23T12:00:00Z';
const SETUP = 's1';
const ARROWS = 'a1';
const FIELDS = { distanceM: 18, scaleValueMm: 20, note: null, measuredAt: AT };

const markOf = (id: string, over: Partial<Mark> = {}): Mark => ({
  id,
  version: 1,
  createdAt: AT,
  updatedAt: AT,
  deletedAt: null,
  setupId: SETUP,
  arrowSetId: ARROWS,
  distanceM: 18,
  scaleValueMm: 20,
  origin: 'measured',
  measuredAt: AT,
  ...over,
});

const about = { setupId: SETUP, arrowSetId: ARROWS };
const create = (entityId: string, over: Values = {}): NewOp => ({
  kind: 'mark.create',
  entityId,
  ...about,
  body: { ...FIELDS, ...over },
  base: null,
  baseVersion: null,
});
const update = (entityId: string, body: Values, baseVersion: number | null = 1): NewOp => ({
  kind: 'mark.update',
  entityId,
  ...about,
  body,
  base: FIELDS,
  baseVersion,
});
const remove = (entityId: string, baseVersion: number | null = 1): NewOp => ({
  kind: 'mark.delete',
  entityId,
  ...about,
  body: {},
  base: FIELDS,
  baseVersion,
});
const restore = (entityId: string): NewOp => ({ ...remove(entityId, null), kind: 'mark.restore' });
const windage = (windageMm: number, before: number | null, baseVersion = 1): NewOp => ({
  kind: 'setup.windage',
  entityId: SETUP,
  setupId: SETUP,
  arrowSetId: null,
  body: { windageMm },
  base: { windageMm: before },
  baseVersion,
});

/** The API as the queue sees it: marks, versions, idempotency keys, and answers cut on demand. */
function fakeServer(start: Mark[] = []) {
  const marks = new Map(start.map((m) => [m.id, m]));
  const trash = new Map<string, Mark>();
  const setup = { version: 1, windageMm: null as number | null };
  const keys = new Map<string, unknown>();
  const calls: string[] = [];
  const planned: (ApiErrorInit | 'lost')[] = [];
  const fail = (code: ApiErrorInit['code'], params = {}) => {
    throw new ApiError({ code, params });
  };

  async function call(method: string, path: string, options: RequestOptions = {}) {
    await Promise.resolve();
    if (method !== 'GET') calls.push(`${method} ${path}`);
    const plan = method === 'GET' ? undefined : planned.shift();
    if (plan !== undefined && plan !== 'lost') throw new ApiError(plan);
    const answer = handle(method, path, options);
    // The server did it, and the answer never arrived.
    if (plan === 'lost') throw new ApiError({ code: 'SM-NET-504-001' });
    return answer;
  }

  function handle(method: string, path: string, { body, version, idempotencyKey }: RequestOptions) {
    if (idempotencyKey !== undefined && keys.has(idempotencyKey)) return keys.get(idempotencyKey);
    const answer = write(method, path, (body ?? {}) as Partial<Mark>, version);
    if (idempotencyKey !== undefined) keys.set(idempotencyKey, answer);
    return answer;
  }

  function write(method: string, path: string, body: Partial<Mark>, version?: number) {
    if (path === `/setups/${SETUP}/marks`) return { items: [...marks.values()] };
    if (path === `/setups/${SETUP}`) {
      if (method === 'GET') return { ...setup };
      if (version !== setup.version) fail('SM-CORE-412-001');
      Object.assign(setup, body, { version: setup.version + 1 });
      return { ...setup };
    }
    const id =
      method === 'POST' && path === '/marks' ? (body.id ?? '') : (path.split('/')[2] ?? '');
    if (path.endsWith('/restore')) {
      const gone = trash.get(id);
      if (gone === undefined) return fail('SM-CORE-404-002', { resource: 'mark' });
      trash.delete(id);
      const back = { ...gone, version: gone.version + 1 };
      marks.set(id, back);
      return back;
    }
    const current = marks.get(id);
    const at = [...marks.values()].find((m) => m.distanceM === body.distanceM && m.id !== id);
    if (method === 'POST') {
      if (at !== undefined) fail('SM-MARK-409-001', { existingMarkId: at.id, distanceM: 18 });
      if (current !== undefined) fail('SM-CORE-409-002', { resource: 'mark' });
      const made = markOf(id, body);
      marks.set(id, made);
      return made;
    }
    if (current === undefined) return fail('SM-CORE-404-002', { resource: 'mark' });
    if (version === undefined) return fail('SM-CORE-428-001');
    if (version !== current.version) return fail('SM-CORE-412-001');
    if (method === 'DELETE') {
      marks.delete(id);
      trash.set(id, current);
      return undefined;
    }
    if (at !== undefined) return fail('SM-MARK-409-001', { existingMarkId: at.id });
    const next = { ...current, ...body, version: current.version + 1 };
    marks.set(id, next);
    return next;
  }

  const verb = (method: string) => (path: string, options?: RequestOptions) =>
    call(method, path, options);
  const http = {
    get: verb('GET'),
    post: verb('POST'),
    put: verb('PUT'),
    patch: verb('PATCH'),
    delete: verb('DELETE'),
    newIdempotencyKey: () => 'k',
  } as HttpClient;
  return {
    http,
    marks,
    trash,
    setup,
    calls,
    keys,
    plan: (...p: typeof planned) => planned.push(...p),
  };
}

function phone(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: <T>(key: string) => Promise.resolve(structuredClone(data.get(key)) as T | undefined),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    del: async (key) => void data.delete(key),
    keys: () => Promise.resolve([...data.keys()]),
  };
}

async function start(
  server: ReturnType<typeof fakeServer>,
  options: Partial<OutboxOptions> = {},
  userId = 'u1',
) {
  const outbox = createOutbox({
    http: server.http,
    store: phone(),
    currentUserId: () => Promise.resolve(userId),
    nowIso: () => AT,
    ...options,
  });
  await outbox.open(userId);
  return outbox;
}
const kinds = (outbox: Awaited<ReturnType<typeof start>>) =>
  outbox.state().ops.map((op) => [op.kind, op.status]);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('sending', () => {
  it('sends in order and leaves nothing behind', async () => {
    const server = fakeServer([markOf('b', { distanceM: 30 })]);
    const outbox = await start(server, { isOnline: () => online });
    let online = false;
    await outbox.add(create('a'));
    await outbox.add(remove('b'));
    await outbox.add(update('a', { distanceM: 30 }, null));
    expect(server.calls).toEqual([]);
    online = true;
    await outbox.flush();
    expect(server.calls).toEqual(['POST /marks', 'DELETE /marks/b', 'PATCH /marks/a']);
    expect(server.marks.get('a')?.distanceM).toBe(30);
    expect(outbox.state().ops).toEqual([]);
  });

  it('creates and corrects with no signal as one request with the last value', async () => {
    const server = fakeServer();
    let online = false;
    const outbox = await start(server, { isOnline: () => online });
    await outbox.add(create('a'));
    await outbox.add(update('a', { scaleValueMm: 25 }, null));
    online = true;
    await outbox.flush();
    expect(server.calls).toEqual(['POST /marks']);
    expect(server.marks.get('a')?.scaleValueMm).toBe(25);
  });

  it('survives closing the app', async () => {
    const server = fakeServer();
    const store = phone();
    const first = await start(server, { store, isOnline: () => false });
    await first.add(create('a'));
    const second = await start(server, { store });
    expect(second.state().ops).toHaveLength(1);
    await second.flush();
    expect(server.calls).toEqual(['POST /marks']);
    expect(store.data.size).toBe(0);
  });

  it('hands the copy of the server over before the op leaves the queue', async () => {
    const server = fakeServer();
    const seen: number[] = [];
    const outbox = await start(server, {
      onApplied: (op, copy) => {
        seen.push(outbox.state().ops.length, copy?.version ?? -1);
        expect(op.entityId).toBe('a');
      },
    });
    await outbox.add(create('a'));
    await outbox.flush();
    expect(seen).toEqual([1, 1]);
  });

  it('sends each op once from two tabs on one phone', async () => {
    const server = fakeServer();
    const shared = { store: phone(), lock: tabLock() };
    const one = await start(server, { ...shared, isOnline: () => online });
    const two = await start(server, { ...shared, isOnline: () => online });
    let online = false;
    await one.add(create('a'));
    await two.add(create('b', { distanceM: 30 }));
    online = true;
    await Promise.all([one.flush(), two.flush()]);
    expect(server.calls).toEqual(['POST /marks', 'POST /marks']);
    expect(server.marks.size).toBe(2);
    expect([one.state().ops, two.state().ops]).toEqual([[], []]);
  });
});

describe('no answer', () => {
  it('tries again after 5 s, 30 s, 2 min and then every 5 min', async () => {
    const server = fakeServer();
    server.plan(...Array.from({ length: 5 }, () => ({ code: 'SM-NET-503-001' }) as const));
    const outbox = await start(server);
    await outbox.add(create('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(server.calls).toHaveLength(1);
    let sent = 1;
    for (const wait of [...RETRY_AFTER_MS, RETRY_AFTER_MS[3]]) {
      await vi.advanceTimersByTimeAsync(wait - 1);
      expect(server.calls).toHaveLength(sent);
      await vi.advanceTimersByTimeAsync(1);
      sent += 1;
      expect(server.calls).toHaveLength(sent);
    }
    expect(outbox.state().ops).toEqual([]);
  });

  it('waits what a 429 asks for', async () => {
    const server = fakeServer();
    server.plan({ code: 'SM-CORE-429-001', params: { retryAfterS: 60 } });
    const outbox = await start(server);
    await outbox.add(create('a'));
    await vi.advanceTimersByTimeAsync(59_999);
    expect(server.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.calls).toHaveLength(2);
  });

  it('does not take the page of a public wifi for a refusal', async () => {
    const server = fakeServer();
    server.plan({ code: 'SM-NET-500-001', httpStatus: 403 });
    const outbox = await start(server);
    await outbox.add(create('a'));
    await vi.advanceTimersByTimeAsync(0);
    expect(kinds(outbox)).toEqual([['mark.create', 'pending']]);
  });

  it.each([
    ['create', [], create('a')],
    ['edit', [markOf('a')], update('a', { scaleValueMm: 25 })],
    ['delete', [markOf('a')], remove('a')],
  ])('does not repeat a %s the server did before the cut', async (_name, marks, op) => {
    const server = fakeServer(marks);
    server.plan('lost');
    const outbox = await start(server);
    await outbox.add(op);
    await vi.advanceTimersByTimeAsync(0);
    expect(outbox.state().ops).toHaveLength(1);
    // Past the 24 h of the idempotency keys.
    server.keys.clear();
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
    expect(server.marks.size).toBe(op.kind === 'mark.delete' ? 0 : 1);
    expect(server.marks.get('a')?.version ?? 0).toBeLessThanOrEqual(2);
  });

  it('does not repeat a restore either', async () => {
    const server = fakeServer();
    server.trash.set('a', markOf('a'));
    server.plan('lost');
    const outbox = await start(server);
    await outbox.add(restore('a'));
    await vi.advanceTimersByTimeAsync(0);
    server.keys.clear();
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
    expect(server.marks.has('a')).toBe(true);
  });
});

describe('the mark changed on another device', () => {
  it('sends it again when the other change was about something else', async () => {
    const server = fakeServer([markOf('a', { version: 5, note: 'rain' })]);
    const outbox = await start(server);
    await outbox.add(update('a', { scaleValueMm: 25 }));
    await outbox.flush();
    expect(server.marks.get('a')).toMatchObject({ scaleValueMm: 25, note: 'rain', version: 6 });
    expect(outbox.state().ops).toEqual([]);
  });

  it('asks when both changed the same, and nothing is overwritten', async () => {
    const server = fakeServer([markOf('a', { version: 5, scaleValueMm: 30 })]);
    const onRefused = vi.fn();
    const outbox = await start(server, { onRefused });
    await outbox.add(update('a', { scaleValueMm: 25 }));
    await outbox.flush();
    expect(onRefused).toHaveBeenCalledOnce();
    expect(outbox.state().ops[0]).toMatchObject({
      status: 'blocked',
      error: { code: 'SM-CORE-412-001' },
      server: { version: 5, values: { scaleValueMm: 30 } },
    });
    expect(server.marks.get('a')?.scaleValueMm).toBe(30);

    const { opId = '' } = outbox.state().ops[0] ?? {};
    await outbox.resolve(opId, 'mine');
    await outbox.flush();
    expect(server.marks.get('a')?.scaleValueMm).toBe(25);
    expect(outbox.state().ops).toEqual([]);
  });

  it('asks before deleting a mark that is no longer the one the archer saw', async () => {
    const server = fakeServer([markOf('a', { version: 5, scaleValueMm: 30 })]);
    const outbox = await start(server);
    await outbox.add(remove('a'));
    await outbox.flush();
    expect(kinds(outbox)).toEqual([['mark.delete', 'blocked']]);
    expect(server.marks.has('a')).toBe(true);
    await outbox.resolve(outbox.state().ops[0]?.opId ?? '', 'theirs');
    expect(outbox.state().ops).toEqual([]);
  });

  it('compares instants, not how they are written', async () => {
    const server = fakeServer([
      markOf('a', { version: 5, measuredAt: '2026-12-23T12:00:00.000Z' }),
    ]);
    const outbox = await start(server);
    await outbox.add(update('a', { measuredAt: AT }));
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
    expect(server.calls).toHaveLength(1);
  });

  it('follows the same rules with the windage of the setup', async () => {
    const server = fakeServer();
    Object.assign(server.setup, { version: 4, windageMm: 9 });
    const outbox = await start(server);
    await outbox.add(windage(2, null));
    await outbox.flush();
    expect(outbox.state().ops[0]).toMatchObject({ server: { values: { windageMm: 9 } } });
    await outbox.resolve(outbox.state().ops[0]?.opId ?? '', 'mine');
    await outbox.flush();
    expect(server.setup.windageMm).toBe(2);
  });
});

describe('refused', () => {
  it('keeps the mark and goes on with the others', async () => {
    const server = fakeServer();
    server.plan({ code: 'SM-MARK-422-001', params: { minMm: 0, maxMm: 10 } });
    const outbox = await start(server, { isOnline: () => online });
    let online = false;
    await outbox.add(create('a'));
    await outbox.add(create('b', { distanceM: 30 }));
    online = true;
    await outbox.flush();
    expect(kinds(outbox)).toEqual([['mark.create', 'blocked']]);
    expect([...server.marks.keys()]).toEqual(['b']);
  });

  it('replaces the mark that took the distance only when the archer says so', async () => {
    const server = fakeServer([markOf('x', { version: 3, scaleValueMm: 40 })]);
    const outbox = await start(server);
    await outbox.add(create('a'));
    await outbox.flush();
    expect(kinds(outbox)).toEqual([['mark.create', 'blocked']]);
    await outbox.resolve(outbox.state().ops[0]?.opId ?? '', 'mine');
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
    expect([...server.marks.values()]).toMatchObject([{ id: 'x', scaleValueMm: 20, version: 4 }]);
  });

  it('says so when the edited mark was deleted elsewhere', async () => {
    const server = fakeServer();
    const outbox = await start(server);
    await outbox.add(update('a', { scaleValueMm: 25 }));
    await outbox.flush();
    expect(outbox.state().ops[0]?.error?.code).toBe('SM-CORE-404-002');
    await outbox.resolve(outbox.state().ops[0]?.opId ?? '', 'mine');
    await outbox.flush();
    expect([...server.marks.values()]).toMatchObject([{ distanceM: 18, scaleValueMm: 25 }]);
  });
});

describe('whose marks they are', () => {
  it.each([
    ['another archer', 'u2'],
    ['nobody', null],
  ])('sends nothing when the server says it is %s', async (_name, who) => {
    const server = fakeServer();
    const outbox = await start(server, { currentUserId: () => Promise.resolve(who) });
    await outbox.add(create('a'));
    await outbox.flush();
    expect(server.calls).toEqual([]);
    expect(outbox.state().ops).toHaveLength(1);
  });

  it('keeps the marks of an archer hidden while another one uses the phone', async () => {
    const server = fakeServer();
    const store = phone();
    let who = 'u1';
    let online = false;
    const outbox = await start(server, {
      store,
      isOnline: () => online,
      currentUserId: () => Promise.resolve(who),
    });
    await outbox.add(create('a'));
    who = 'u2';
    online = true;
    await outbox.open('u2');
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
    expect(server.calls).toEqual([]);

    who = 'u1';
    await outbox.open('u1');
    await outbox.flush();
    expect(server.calls).toEqual(['POST /marks']);
  });

  it('waits for sign-in on a 401', async () => {
    const server = fakeServer();
    server.plan({ code: 'SM-CORE-401-001' });
    const outbox = await start(server);
    await outbox.add(create('a'));
    await vi.advanceTimersByTimeAsync(600_000);
    expect(server.calls).toHaveLength(1);
    await outbox.open('u1');
    await outbox.flush();
    expect(outbox.state().ops).toEqual([]);
  });

  it('erases the queue on signing out, even with a request on its way', async () => {
    const server = fakeServer();
    const store = phone();
    const outbox = await start(server, { store });
    await outbox.add(create('a'));
    const sending = outbox.flush();
    await outbox.close();
    await sending;
    expect(store.data.size).toBe(0);
    expect(outbox.state().ops).toEqual([]);
    await expect(outbox.add(create('b'))).rejects.toThrow('closed');
  });
});

describe('a phone that cannot store', () => {
  it('sends from memory and says that closing the app would lose it', async () => {
    const server = fakeServer();
    let online = false;
    const fail = () => Promise.reject(new Error('full'));
    const store = { get: fail, set: fail, del: fail, keys: fail };
    const outbox = await start(server, { store, isOnline: () => online });
    await outbox.add(create('a'));
    await outbox.add(create('b', { distanceM: 30 }));
    expect(outbox.state()).toMatchObject({ storageFailed: true, ops: [{}, {}] });
    expect(applyToMarks([], outbox.state().ops)).toHaveLength(2);
    online = true;
    await outbox.flush();
    expect(server.marks.size).toBe(2);
  });

  it('does not hang when the storage never answers', async () => {
    const server = fakeServer();
    const never = () => new Promise<never>(() => undefined);
    const store = { get: never, set: never, del: never, keys: never };
    const opening = start(server, { store, isOnline: () => false });
    await vi.advanceTimersByTimeAsync(1500);
    const outbox = await opening;
    const adding = outbox.add(create('a'));
    await vi.advanceTimersByTimeAsync(10_000);
    await adding;
    expect(outbox.state()).toMatchObject({ storageFailed: true, ops: [{ entityId: 'a' }] });
  });
});

it('sends nothing while the app is too old, and everything stays', async () => {
  const server = fakeServer();
  const outbox = await start(server, { canSend: () => false });
  await outbox.add(create('a'));
  await outbox.flush();
  expect(server.calls).toEqual([]);
  expect(outbox.state().ops).toHaveLength(1);
});

it('tries again later when nobody can say whether the app is too old', async () => {
  vi.useFakeTimers();
  const server = fakeServer();
  const canSend = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch'));
  canSend.mockResolvedValue(true);
  const outbox = await start(server, { canSend });
  await outbox.add(create('a'));
  await vi.advanceTimersByTimeAsync(0);
  // Nothing was sent, so the mark has no attempts: this is how the archer hears about it.
  expect(outbox.state()).toMatchObject({ delayed: true, ops: [{ attempts: 0 }] });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(outbox.state()).toMatchObject({ delayed: false, ops: [] });
});
