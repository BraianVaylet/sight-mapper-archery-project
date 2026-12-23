import {
  ApiError,
  applyToMarks,
  fieldsOf,
  opsOfPair,
  useHttp,
  type MarkFields,
  type OutboxOp,
  type PendingMark,
} from '@sight-mapper/client';
import { mark, type CreateMark, type Mark, type UpdateMark } from '@sight-mapper/schemas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { z } from 'zod';
import { nowIso } from '../../app/device-time.js';
import { keepStorage } from '../../app/offline/browser.js';
import { useOutboxState, usePhone } from '../../app/offline/provider.js';
import { setupHooks } from '../setups/setups.js';
import { marksKey } from './marks-key.js';

const listSchema = z.object({ items: z.array(mark) });

/**
 * Every live mark of one (setup, arrow set) pair, nearest first (HU-MRK-04), as the archer left
 * them: what the server last said with their unsent changes on top (ADR-014).
 */
export function useMarks(setupId: string, arrowSetId: string | undefined) {
  const http = useHttp();
  const { ops } = useOutboxState();
  const query = useQuery({
    queryKey: marksKey(setupId, arrowSetId ?? ''),
    enabled: arrowSetId !== undefined,
    queryFn: ({ signal }) =>
      http.get(`/setups/${encodeURIComponent(setupId)}/marks`, {
        query: { arrowSetId: arrowSetId ?? '' },
        signal,
        schema: listSchema,
      }),
  });

  const items = query.data?.items;
  // Without the server's list there is nothing to put them on: some marks passed off as all of them
  // would give the model, and the archer, a wrong picture.
  const data = useMemo(
    () =>
      items === undefined
        ? undefined
        : { items: applyToMarks(items, opsOfPair(ops, setupId, arrowSetId ?? '')) },
    [items, ops, setupId, arrowSetId],
  );
  return {
    data,
    error: query.error,
    isPending: query.isPending,
    isLoadingError: query.isLoadingError,
    refetch: query.refetch,
  };
}

/** What an action leaves: the mark it was about, and the way back. */
export type Done = { id: string; distanceM: number; undo: () => Promise<unknown> };

const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** Only what the archer changed: two devices that touch different fields do not collide. */
function changesOf(before: MarkFields, patch: UpdateMark): Partial<MarkFields> {
  const { distanceM, scaleValueMm, note, measuredAt } = patch;
  return {
    ...(distanceM === undefined || distanceM === before.distanceM ? {} : { distanceM }),
    ...(scaleValueMm === undefined || scaleValueMm === before.scaleValueMm ? {} : { scaleValueMm }),
    ...(note === undefined || note === before.note ? {} : { note }),
    ...(measuredAt === undefined || sameInstant(measuredAt, before.measuredAt)
      ? {}
      : { measuredAt }),
  };
}

const distanceTaken = (by: Mark) =>
  new ApiError({
    code: 'SM-MARK-409-001',
    params: { existingMarkId: by.id, distanceM: by.distanceM },
  });

/** Not sent, or refused: the server never had this mark. */
const isUnsentCreate = (op: OutboxOp) =>
  op.kind === 'mark.create' &&
  (op.status === 'blocked' || (op.status === 'pending' && op.attempts === 0));

/**
 * The writes of the sight screen. They go to the queue on the phone and the screen shows them at
 * once (RF-X-04, RF-X-10): an action is done when the phone has it, not when the server answers.
 * A distance that is already taken is asked about here, before anything is queued.
 */
export function useMarkActions(setupId: string, arrowSetId: string) {
  const client = useQueryClient();
  const { outbox } = usePhone();
  const key = marksKey(setupId, arrowSetId);

  // Read when the archer acts, not when the screen was drawn.
  const fromServer = () => client.getQueryData<{ items: Mark[] }>(key)?.items ?? [];
  const shown = (): PendingMark[] =>
    applyToMarks(fromServer(), opsOfPair(outbox.state().ops, setupId, arrowSetId));
  const at = (distanceM: number) => shown().find((item) => item.distanceM === distanceM);
  const find = (id: string) => {
    const found = shown().find((item) => item.id === id);
    if (found === undefined) {
      throw new ApiError({ code: 'SM-CORE-404-002', params: { resource: 'mark' } });
    }
    return found;
  };
  /** `null` for a mark the server has not confirmed: the queue fills it in. */
  const versionOf = (id: string) => fromServer().find((item) => item.id === id)?.version ?? null;

  const addNew = (id: string, fields: MarkFields) =>
    outbox.add({
      kind: 'mark.create',
      entityId: id,
      setupId,
      arrowSetId,
      body: fields,
      base: null,
      baseVersion: null,
    });

  async function create(input: CreateMark): Promise<Done> {
    const fields: MarkFields = {
      distanceM: input.distanceM,
      scaleValueMm: input.scaleValueMm,
      note: input.note ?? null,
      // When it was measured, not when it is sent.
      measuredAt: input.measuredAt ?? nowIso(),
    };
    const taken = at(input.distanceM);
    if (taken !== undefined) {
      if (!input.replace) throw distanceTaken(taken);
      // The mark that is there takes the new reading, so exactly one stays (HU-MRK-02).
      return update(taken.id, fields);
    }
    await addNew(input.id, fields);
    keepStorage();
    return { id: input.id, distanceM: fields.distanceM, undo: () => remove(input.id) };
  }

  async function update(id: string, patch: UpdateMark): Promise<Done> {
    const current = find(id);
    const before = fieldsOf(current);
    const body = changesOf(before, patch);
    const distanceM = body.distanceM ?? current.distanceM;
    if (Object.keys(body).length === 0) return { id, distanceM, undo: () => Promise.resolve() };

    const taken = body.distanceM === undefined ? undefined : at(body.distanceM);
    if (taken !== undefined && patch.replace !== true) throw distanceTaken(taken);
    const other = taken === undefined ? undefined : await remove(taken.id);
    await outbox.add({
      kind: 'mark.update',
      entityId: id,
      setupId,
      arrowSetId,
      body,
      base: before,
      baseVersion: versionOf(id),
    });
    return {
      id,
      distanceM,
      undo: async () => {
        await update(id, before);
        await other?.undo();
      },
    };
  }

  async function remove(id: string): Promise<Done> {
    const current = find(id);
    const fields = fieldsOf(current);
    const mine = () => outbox.state().ops.filter((op) => op.entityId === id);
    const unsent = mine().some(isUnsentCreate);
    const about = { entityId: id, setupId, arrowSetId, body: {}, base: fields };
    await outbox.add({ kind: 'mark.delete', ...about, baseVersion: versionOf(id) });
    // Created and deleted without leaving the phone: there is nothing in the trash to restore.
    const neverLeft = unsent && mine().length === 0;
    return {
      id,
      distanceM: current.distanceM,
      undo: async () => {
        const taken = at(fields.distanceM);
        if (taken !== undefined) throw distanceTaken(taken);
        if (neverLeft) await addNew(id, fields);
        else await outbox.add({ kind: 'mark.restore', ...about, baseVersion: null });
      },
    };
  }

  /** The base windage of the setup (F1-42), through the same queue. */
  async function setWindage(windageMm: number | null, before: number | null) {
    await outbox.add({
      kind: 'setup.windage',
      entityId: setupId,
      setupId,
      arrowSetId: null,
      body: { windageMm },
      base: { windageMm: before },
      baseVersion: setupHooks.cachedVersion(client, setupId) ?? null,
    });
    return { undo: (): Promise<unknown> => setWindage(before, windageMm) };
  }

  return { create, update, remove, setWindage };
}
