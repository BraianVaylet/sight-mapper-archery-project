import type { Choice, OutboxOp, SendResult } from './types.js';

type Ops = readonly OutboxOp[];

const lastIndexOf = (ops: Ops, entityId: string) =>
  ops.findLastIndex((op) => op.entityId === entityId);

/** Never sent, or refused for good: either way the server does not have it. */
const isLoose = (op: OutboxOp) =>
  op.status === 'blocked' || (op.status === 'pending' && op.attempts === 0);

/** An op as if it had just been made. */
function fresh(op: OutboxOp, opId: string, changes: Partial<OutboxOp> = {}): OutboxOp {
  const clean = { ...op, status: 'pending' as const, attempts: 0, ...changes, opId };
  delete clean.error;
  delete clean.server;
  return clean;
}

/**
 * Adds an op, folding it into the last one about the same mark when the server cannot have that one
 * yet: a mark written and corrected with no signal goes out once, with its last value.
 *
 * Marks hold a distance each and the server refuses two at the same one, so an op that takes or
 * frees a distance keeps its place after what others did in between.
 */
export function enqueue(ops: Ops, op: OutboxOp): OutboxOp[] {
  const index = lastIndexOf(ops, op.entityId);
  const last = ops[index];
  if (last === undefined || !isLoose(last)) return [...ops, op];

  const without = ops.filter((_, i) => i !== index);
  const blocked = last.status === 'blocked';
  // What follows a blocked op was already sent past it, so it holds no place in the line.
  const isLast = blocked || index === ops.length - 1;
  /** `merged` in the place of the last op, or at the end if that one was out of the line. */
  const put = (merged: OutboxOp) =>
    blocked ? [...without, merged] : ops.map((other, i) => (i === index ? merged : other));

  const step = `${last.kind} > ${op.kind}`;
  switch (step) {
    case 'mark.create > mark.update':
    case 'mark.update > mark.update':
    case 'setup.windage > setup.windage':
      if (op.body.distanceM !== undefined && !isLast) break;
      return put(fresh(last, op.opId, { body: { ...last.body, ...op.body } }));
    case 'mark.create > mark.delete':
    case 'mark.restore > mark.delete':
      return without;
    case 'mark.delete > mark.restore':
      if (!isLast) break;
      return without;
    case 'mark.update > mark.delete':
      // Behind a blocked op it would never leave. A loose one is sent first: "undo" needs it.
      if (!blocked) break;
      return [...without, { ...op, base: last.base, baseVersion: last.baseVersion }];
  }
  return [...ops, op];
}

/** The first op in line. A refused one holds back only what was done to the same mark. */
export function nextToSend(ops: Ops): OutboxOp | undefined {
  const held = new Set<string>();
  for (const op of ops) {
    if (op.status === 'blocked') held.add(op.entityId);
    else if (!held.has(op.entityId)) return op;
  }
  return undefined;
}

/** The queue before a request leaves: from here on the server may have the op. */
export const markSending = (ops: Ops, opId: string): OutboxOp[] =>
  ops.map((op) =>
    op.opId === opId ? { ...op, status: 'sending', attempts: op.attempts + 1 } : op,
  );

/** The queue after an answer. */
export function settle(ops: Ops, opId: string, result: SendResult): OutboxOp[] {
  const index = ops.findIndex((op) => op.opId === opId);
  const sent = ops[index];
  if (sent === undefined) return [...ops];

  switch (result.kind) {
    case 'retry':
      return ops.map((op) => (op === sent ? { ...op, status: 'pending' } : op));
    case 'rebase':
      return ops.map((op) =>
        op === sent ? { ...op, status: 'pending', baseVersion: result.version } : op,
      );
    case 'applied':
      return ops
        .filter((op) => op !== sent)
        .map((op) =>
          op.entityId === sent.entityId && result.version !== undefined
            ? { ...op, baseVersion: result.version }
            : op,
        );
    case 'blocked': {
      const { error, server } = result;
      const blocked: OutboxOp = {
        ...sent,
        status: 'blocked',
        error,
        ...(server === undefined ? {} : { server }),
      };
      // What the archer did after may be the very fix ("off the scale", then corrected).
      const later = ops.filter((op, i) => i > index && op.entityId === sent.entityId);
      const rest = ops
        .map((op) => (op === sent ? blocked : op))
        .filter((op) => !later.includes(op));
      return later.reduce<OutboxOp[]>(enqueue, rest);
    }
  }
}

/** The mark that holds the distance this op wants, when that is why it was refused. */
export function distanceTakenBy(op: OutboxOp): string | undefined {
  const id = op.error?.params['existingMarkId'];
  return op.error?.code === 'SM-MARK-409-001' && typeof id === 'string' ? id : undefined;
}

/**
 * What the archer chose about a refused op. `theirs` drops everything they did to that mark.
 * `mine` sends it again so that it wins, each reason in its own way.
 */
export function resolveOp(ops: Ops, opId: string, choice: Choice, newId: () => string): OutboxOp[] {
  const op = ops.find((other) => other.opId === opId);
  if (op?.status !== 'blocked') return [...ops];
  if (choice === 'theirs') return ops.filter((other) => other.entityId !== op.entityId);

  const replace = (...by: OutboxOp[]) => ops.flatMap((other) => (other === op ? by : [other]));
  /** No version and no base: whatever the server has there, the archer chose to overwrite it. */
  const force = { base: null, baseVersion: null } as const;

  const takenBy = distanceTakenBy(op);
  if (takenBy !== undefined && takenBy !== op.entityId) {
    if (op.kind === 'mark.create') {
      // The mark already there takes the new reading, as a replace does in the API.
      const body = { ...op.body };
      delete body.distanceM;
      return replace(
        fresh(op, newId(), { kind: 'mark.update', entityId: takenBy, body, ...force }),
      );
    }
    return replace(
      fresh(op, newId(), { kind: 'mark.delete', entityId: takenBy, body: {}, ...force }),
      fresh(op, newId()),
    );
  }
  if (op.kind === 'mark.update' && op.error?.code.startsWith('SM-CORE-404')) {
    // Deleted elsewhere: it comes back as a new mark, with what the archer saw plus their change.
    return replace(
      fresh(op, newId(), {
        kind: 'mark.create',
        entityId: newId(),
        body: { ...op.base, ...op.body },
        ...force,
      }),
    );
  }
  if (op.server !== undefined) {
    return replace(fresh(op, newId(), { base: op.server.values, baseVersion: op.server.version }));
  }
  return replace(fresh(op, newId()));
}
