import { mark, setupView, type Mark } from '@sight-mapper/schemas';
import { z } from 'zod';
import { ApiError, isApiError } from '../api-error.js';
import type { HttpClient } from '../http.js';
import { fieldsOf } from './overlay.js';
import type { OutboxOp, SendResult, Values } from './types.js';

/** What the server has now of the thing an op is about. */
export type ServerCopy = Mark | { version: number; windageMm: number | null };

export type Sent = {
  result: SendResult | { kind: 'signedOut' };
  /** The server's copy after an applied op: the screen's list takes it at once. */
  copy?: ServerCopy | undefined;
  /** A 429 says how long to wait. */
  retryAfterMs?: number | undefined;
};

const marksList = z.object({ items: z.array(mark) });
const path = (...ids: string[]) => ids.map(encodeURIComponent).join('/');

const valuesOf = (copy: ServerCopy): Values =>
  'windageMm' in copy ? { windageMm: copy.windageMm } : fieldsOf(copy);

/** Same instant, whatever the spelling: the server may write `.000` or not. */
const same = (key: string, a: unknown, b: unknown) =>
  key === 'measuredAt' && typeof a === 'string' && typeof b === 'string'
    ? Date.parse(a) === Date.parse(b)
    : (a ?? null) === (b ?? null);

const agree = (keys: readonly string[], a: Values, b: Values) =>
  keys.every((key) => same(key, a[key as keyof Values], b[key as keyof Values]));

async function copyOf(http: HttpClient, op: OutboxOp): Promise<ServerCopy | undefined> {
  if (op.arrowSetId === null) {
    return http.get(`/setups/${path(op.entityId)}`, { schema: setupView });
  }
  const { items } = await http.get(`/setups/${path(op.setupId)}/marks`, {
    query: { arrowSetId: op.arrowSetId },
    schema: marksList,
  });
  return items.find((item) => item.id === op.entityId);
}

async function request(http: HttpClient, op: OutboxOp): Promise<ServerCopy | undefined> {
  const version = op.baseVersion === null ? {} : { version: op.baseVersion };
  switch (op.kind) {
    case 'mark.create':
      return http.post('/marks', {
        body: {
          id: op.entityId,
          setupId: op.setupId,
          arrowSetId: op.arrowSetId,
          ...op.body,
          replace: false,
        },
        idempotencyKey: op.opId,
        schema: mark,
      });
    case 'mark.update':
      return http.patch(`/marks/${path(op.entityId)}`, { body: op.body, schema: mark, ...version });
    case 'mark.delete':
      await http.delete(`/marks/${path(op.entityId)}`, version);
      return undefined;
    case 'mark.restore':
      return http.post(`/marks/${path(op.entityId)}/restore`, {
        idempotencyKey: op.opId,
        schema: mark,
      });
    case 'setup.windage':
      return http.patch(`/setups/${path(op.entityId)}`, {
        body: op.body,
        schema: setupView,
        ...version,
      });
  }
}

const applied = (copy: ServerCopy | undefined): Sent => ({
  result: { kind: 'applied', version: copy?.version },
  copy,
});
const refused = (error: ApiError, copy?: ServerCopy): Sent => ({
  result: {
    kind: 'blocked',
    error: { code: error.code, messageKey: error.messageKey, params: error.params },
    ...(copy === undefined ? {} : { server: { version: copy.version, values: valuesOf(copy) } }),
  },
});

/** A stale version: only a real disagreement about what this op touches is worth a question. */
function compare(op: OutboxOp, copy: ServerCopy | undefined, error: ApiError): Sent {
  if (copy === undefined) return op.kind === 'mark.delete' ? applied(undefined) : refused(error);
  const theirs = valuesOf(copy);
  const changed = Object.keys(op.body);
  if (op.kind !== 'mark.delete' && agree(changed, op.body, theirs)) return applied(copy);
  // With no base the archer has already chosen theirs over whatever is there.
  const seen = op.kind === 'mark.delete' ? Object.keys(op.base ?? {}) : changed;
  if (op.base === null || agree(seen, op.base, theirs)) {
    return { result: { kind: 'rebase', version: copy.version } };
  }
  return refused(error, copy);
}

/** Sends one op and says what the answer means (the table of the plan, ADR-014 point 6). */
export async function sendOp(http: HttpClient, op: OutboxOp): Promise<Sent> {
  try {
    if (op.baseVersion === null && op.kind !== 'mark.create' && op.kind !== 'mark.restore') {
      // This phone never saw a version of it: ask, and compare as with a stale one.
      const copy = await copyOf(http, op);
      const code = copy === undefined ? 'SM-CORE-404-002' : 'SM-CORE-412-001';
      return compare(op, copy, new ApiError({ code }));
    }
    return applied(await request(http, op));
  } catch (error) {
    try {
      return await explain(http, op, error);
    } catch (again) {
      return failed(again);
    }
  }
}

async function explain(http: HttpClient, op: OutboxOp, error: unknown): Promise<Sent> {
  if (!isApiError(error)) return failed(error);
  const own = error.params['existingMarkId'] === op.entityId;
  switch (error.code) {
    case 'SM-CORE-409-002':
      if (op.kind === 'mark.create') return applied(await copyOf(http, op));
      break;
    case 'SM-MARK-409-001':
      if (op.kind === 'mark.create' && own) return applied(await copyOf(http, op));
      break;
    case 'SM-CORE-404-002':
      if (op.kind === 'mark.delete') return applied(undefined);
      if (op.kind === 'mark.restore') {
        const copy = await copyOf(http, op);
        if (copy !== undefined) return applied(copy);
      }
      break;
    case 'SM-CORE-412-001':
      return compare(op, await copyOf(http, op), error);
  }
  return failed(error);
}

/** What is left after the special cases: try later, sign in, or ask the archer. */
function failed(error: unknown): Sent {
  if (!isApiError(error)) return { result: { kind: 'retry' } };
  if (error.status === 401) return { result: { kind: 'signedOut' } };
  // An answer that is not from the API (a public wifi, a proxy) says nothing about the mark.
  if (error.isNetwork || error.status >= 500 || error.status === 429) {
    const seconds = error.params['retryAfterS'];
    return {
      result: { kind: 'retry' },
      retryAfterMs: typeof seconds === 'number' && seconds > 0 ? seconds * 1000 : undefined,
    };
  }
  return refused(error);
}
