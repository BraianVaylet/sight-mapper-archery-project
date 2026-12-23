import type { Mark, SetupView } from '@sight-mapper/schemas';
import type { MarkFields, OutboxOp } from './types.js';

/** A mark as the archer has it: with `pending`, the server has not confirmed it. */
export type PendingMark = Mark & { pending?: 'waiting' | 'blocked' };

export const fieldsOf = (mark: Mark): MarkFields => ({
  distanceM: mark.distanceM,
  scaleValueMm: mark.scaleValueMm,
  note: mark.note ?? null,
  measuredAt: mark.measuredAt,
});

function withValues(mark: Mark, { note, ...values }: Partial<MarkFields>): Mark {
  const { note: before, ...rest } = mark;
  const shown = note === undefined ? before : note;
  return { ...rest, ...values, ...(shown == null ? {} : { note: shown }) };
}

/** The mark an op is about, when the server's list does not have it. */
function markOf(op: OutboxOp): Mark | undefined {
  const { distanceM, scaleValueMm, note, measuredAt } = { ...op.base, ...op.body };
  if (op.arrowSetId === null || distanceM === undefined || scaleValueMm === undefined) return;
  return {
    id: op.entityId,
    version: op.baseVersion ?? 1,
    createdAt: op.createdAt,
    updatedAt: op.createdAt,
    deletedAt: null,
    setupId: op.setupId,
    arrowSetId: op.arrowSetId,
    distanceM,
    scaleValueMm,
    origin: 'measured',
    ...(note == null ? {} : { note }),
    measuredAt: measuredAt ?? op.createdAt,
  };
}

/** The ops about the marks of one (setup, arrow set) pair. */
export const opsOfPair = (ops: readonly OutboxOp[], setupId: string, arrowSetId: string) =>
  ops.filter((op) => op.setupId === setupId && op.arrowSetId === arrowSetId);

/**
 * The marks of a pair as the archer left them: the server's list with their unsent ops on top,
 * nearest first. Two marks never share a distance (the model rejects them): if another device took
 * it meanwhile, the one on this phone is shown until the server is asked.
 */
export function applyToMarks(marks: readonly Mark[], ops: readonly OutboxOp[]): PendingMark[] {
  const byId = new Map<string, PendingMark>(marks.map((mark) => [mark.id, mark]));
  for (const op of ops) {
    const pending = op.status === 'blocked' ? 'blocked' : 'waiting';
    const current = byId.get(op.entityId);
    if (op.kind === 'mark.delete') {
      if (pending === 'waiting') byId.delete(op.entityId);
      // Refused: it is still there, and the archer has to say what to do with it.
      else if (current !== undefined) byId.set(op.entityId, { ...current, pending });
      continue;
    }
    const next = current === undefined ? markOf(op) : withValues(current, op.body);
    if (next === undefined) continue;
    for (const other of byId.values()) {
      if (other.id !== next.id && other.distanceM === next.distanceM) byId.delete(other.id);
    }
    byId.set(next.id, { ...next, pending });
  }
  return [...byId.values()].sort((a, b) => a.distanceM - b.distanceM);
}

const COUNTS: Partial<Record<OutboxOp['kind'], number>> = {
  'mark.create': 1,
  'mark.restore': 1,
  'mark.delete': -1,
};

/** A setup with its unsent windage, and how many marks it will hold. */
export function applyToSetup<T extends SetupView>(setup: T, ops: readonly OutboxOp[]): T {
  let { windageMm, marksCount } = setup;
  let touched = false;
  for (const op of ops) {
    if (op.setupId !== setup.id) continue;
    touched = true;
    if (op.body.windageMm !== undefined) windageMm = op.body.windageMm;
    if (op.status !== 'blocked') marksCount += COUNTS[op.kind] ?? 0;
  }
  return touched ? { ...setup, windageMm, marksCount: Math.max(0, marksCount) } : setup;
}
