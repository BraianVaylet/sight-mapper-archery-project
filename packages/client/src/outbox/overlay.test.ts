import type { Mark, SetupView } from '@sight-mapper/schemas';
import { describe, expect, it } from 'vitest';
import { applyToMarks, applyToSetup, opsOfPair } from './overlay.js';
import type { OutboxOp } from './types.js';

const AT = '2026-12-23T12:00:00Z';
const mark = (id: string, distanceM: number, scaleValueMm = 20): Mark => ({
  id,
  version: 3,
  createdAt: AT,
  updatedAt: AT,
  deletedAt: null,
  setupId: 's1',
  arrowSetId: 'a1',
  distanceM,
  scaleValueMm,
  origin: 'measured',
  measuredAt: AT,
});
const op = (over: Partial<OutboxOp>): OutboxOp => ({
  opId: 'o1',
  userId: 'u1',
  kind: 'mark.update',
  entityId: 'm1',
  setupId: 's1',
  arrowSetId: 'a1',
  body: {},
  base: null,
  baseVersion: 3,
  createdAt: AT,
  status: 'pending',
  attempts: 0,
  ...over,
});
const FIELDS = { distanceM: 18, scaleValueMm: 20, note: null, measuredAt: AT };

describe('applyToMarks', () => {
  it('leaves the list alone when nothing waits', () => {
    const list = [mark('m1', 18), mark('m2', 30)];
    expect(applyToMarks(list, [])).toEqual(list);
  });

  it('puts an unsent mark in its place, saying it waits', () => {
    const created = op({ kind: 'mark.create', entityId: 'm9', body: { ...FIELDS, distanceM: 25 } });
    const result = applyToMarks([mark('m1', 18), mark('m2', 30)], [created]);
    expect(result.map((m) => [m.id, m.pending])).toEqual([
      ['m1', undefined],
      ['m9', 'waiting'],
      ['m2', undefined],
    ]);
  });

  it('does not repeat a mark the server already has while the answer is on its way', () => {
    const created = op({ kind: 'mark.create', body: FIELDS, status: 'sending', attempts: 1 });
    expect(applyToMarks([mark('m1', 18)], [created])).toHaveLength(1);
  });

  it('shows one mark per distance: the one of this phone', () => {
    const created = op({ kind: 'mark.create', entityId: 'm9', body: { ...FIELDS } });
    expect(applyToMarks([mark('m1', 18)], [created]).map((m) => m.id)).toEqual(['m9']);
  });

  it('clears and sets the note', () => {
    const noted = { ...mark('m1', 18), note: 'wind' };
    expect(applyToMarks([noted], [op({ body: { note: null } })])[0]).not.toHaveProperty('note');
    expect(applyToMarks([mark('m1', 18)], [op({ body: { note: 'rain' } })])[0]?.note).toBe('rain');
  });

  it('keeps an edit in sight when the mark was deleted elsewhere', () => {
    const edit = op({ body: { scaleValueMm: 25 }, base: FIELDS, status: 'blocked' });
    expect(applyToMarks([], [edit])[0]).toMatchObject({
      distanceM: 18,
      scaleValueMm: 25,
      pending: 'blocked',
    });
  });

  it('shows again a mark whose deletion was refused', () => {
    const removed = op({ kind: 'mark.delete', status: 'blocked' });
    expect(applyToMarks([mark('m1', 18)], [removed])[0]).toMatchObject({ pending: 'blocked' });
    expect(applyToMarks([], [removed])).toEqual([]);
  });

  it('skips an op that does not say enough to draw a mark', () => {
    expect(applyToMarks([], [op({ body: { note: 'x' } })])).toEqual([]);
  });
});

describe('applyToSetup', () => {
  const setup = { id: 's1', windageMm: null, marksCount: 2 } as SetupView;

  it('counts the unsent marks and shows the unsent windage', () => {
    const ops = [
      op({ kind: 'mark.create', entityId: 'a' }),
      op({ kind: 'mark.create', entityId: 'b' }),
      op({ kind: 'mark.delete' }),
      op({ kind: 'mark.create', entityId: 'c', setupId: 'other' }),
      op({ kind: 'setup.windage', entityId: 's1', arrowSetId: null, body: { windageMm: 2.5 } }),
    ];
    expect(applyToSetup(setup, ops)).toMatchObject({ windageMm: 2.5, marksCount: 3 });
  });

  it('gives back the same object when nothing is about it', () => {
    expect(applyToSetup(setup, [op({ setupId: 'other' })])).toBe(setup);
  });
});

it('opsOfPair takes the marks of one pair, never the windage', () => {
  const ops = [op({}), op({ arrowSetId: 'a2' }), op({ arrowSetId: null }), op({ setupId: 's2' })];
  expect(opsOfPair(ops, 's1', 'a1')).toEqual([ops[0]]);
});
