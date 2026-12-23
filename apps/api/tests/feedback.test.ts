import { Temporal } from '@js-temporal/polyfill';
import type { ErrorEnvelope } from '@sight-mapper/types';
import type { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { Connection } from 'mongoose';
import { v7 as uuidv7 } from 'uuid';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createContainer } from '../src/composition-root.js';
import type { Clock } from '../src/core/clock/clock.js';
import { connectMongo } from '../src/core/db/connection.js';
import { toDate } from '../src/core/db/temporal.js';
import { createMongoIdempotencyStore } from '../src/core/idempotency/mongo-store.js';
import { createLogger } from '../src/core/logger/logger.js';
import { fakeSession, testEnv } from './helpers/app.js';
import { startReplSet } from './helpers/mongo.js';

// HU-ACC-07: a comment from the app, without an account anywhere else (F1-48).

const START = Temporal.Instant.from('2026-12-23T12:00:00Z');
let now = START;
const clock: Clock = { now: () => now };

let replSet: MongoMemoryReplSet;
let connection: Connection;
let container: ReturnType<typeof createContainer>;

beforeAll(async () => {
  const logger = createLogger({ level: 'silent' });
  replSet = await startReplSet();
  connection = await connectMongo(replSet.getUri('sightmapper_feedback'), logger);
  container = createContainer({
    env: testEnv,
    logger,
    connection,
    session: fakeSession,
    clock,
    idempotencyStore: createMongoIdempotencyStore(connection, clock),
  });
}, 120_000);

afterAll(async () => {
  await connection?.close();
  await replSet?.stop();
});

let user = '';
let counter = 0;
beforeEach(() => {
  now = START;
  user = `feedback-user-${(counter += 1)}`;
});

const send = (body: Record<string, unknown>, key = uuidv7(), as: string | null = user) =>
  Promise.resolve(
    container.app.request('/api/v1/feedback', {
      method: 'POST',
      headers: {
        ...(as === null ? {} : { 'x-test-user': as }),
        'content-type': 'application/json',
        'idempotency-key': key,
      },
      body: JSON.stringify(body),
    }),
  );
const comment = (message = 'No me deja borrar una marca') => ({
  id: uuidv7(),
  message,
  appVersion: '0.2.0',
});
const errorOf = async (response: Response) => ((await response.json()) as ErrorEnvelope).error;
const stored = (userId = user) =>
  connection.db?.collection('feedback').find({ userId }).toArray() ?? Promise.resolve([]);

describe('POST /feedback', () => {
  it('stores the comment under the archer of the session, with the version and the moment', async () => {
    const body = comment('  Muy buena la regla.\nFalta el modo zurdo.  ');
    const response = await send({ ...body, userId: 'someone-else' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: body.id });
    const rows = await stored();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      _id: body.id,
      message: 'Muy buena la regla.\nFalta el modo zurdo.',
      appVersion: '0.2.0',
      createdAt: toDate(START),
    });
    expect(await stored('someone-else')).toHaveLength(0);
  });

  it.each([
    ['nothing written', { message: '   ' }],
    ['more than 1000 characters', { message: 'a'.repeat(1001) }],
    ['a version that is not one', { appVersion: 'latest' }],
  ])('refuses %s: SM-CORE-400-001', async (_name, wrong) => {
    const response = await send({ ...comment(), ...wrong });
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe('SM-CORE-400-001');
    expect(await stored()).toHaveLength(0);
  });

  it('refuses an id that is not a UUIDv7: SM-CORE-400-002', async () => {
    const response = await send({ ...comment(), id: 'uno' });
    expect(response.status).toBe(400);
    expect((await errorOf(response)).code).toBe('SM-CORE-400-002');
  });

  it('takes 5 in 24 hours, then says how long until the next one', async () => {
    for (let sent = 0; sent < 5; sent++) {
      expect((await send(comment())).status).toBe(201);
      now = now.add({ hours: 1 });
    }
    // Five hours after the first: 19 to go.
    const refused = await send(comment());
    expect(refused.status).toBe(429);
    const error = await errorOf(refused);
    expect(error.code).toBe('SM-CORE-429-001');
    expect(error.params).toEqual({ retryAfterS: 19 * 3600 });
    expect(await stored()).toHaveLength(5);

    // Another archer is not held back by it.
    expect((await send(comment(), uuidv7(), `${user}-friend`)).status).toBe(201);

    now = START.add({ hours: 24 });
    expect((await send(comment())).status).toBe(201);
    expect((await send(comment())).status).toBe(429);
  });

  it('arrives once and counts once when the answer was lost and it is sent again', async () => {
    const body = comment();
    const key = uuidv7();
    for (let attempt = 0; attempt < 6; attempt++) {
      const response = await send(body, key);
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ id: body.id });
    }
    expect(await stored()).toHaveLength(1);
    expect((await send(comment())).status).toBe(201);
  });

  it('the same id with another key is a duplicate, not a second comment', async () => {
    const body = comment();
    expect((await send(body)).status).toBe(201);
    const again = await send(body);
    expect(again.status).toBe(409);
    expect((await errorOf(again)).code).toBe('SM-CORE-409-002');
  });

  it('needs a session', async () => {
    expect((await send(comment(), uuidv7(), null)).status).toBe(401);
  });
});
