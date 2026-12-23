import type { Mark } from '@sight-mapper/schemas';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyToMarks, fieldsOf } from './overlay.js';
import { enqueue, markSending, nextToSend, resolveOp, settle } from './queue.js';
import type { NewOp, OutboxOp, SendResult } from './types.js';

const AT = '2026-12-23T12:00:00Z';
let counter = 0;
const id = () => `id-${++counter}`;

const op = (over: Partial<OutboxOp> & Pick<OutboxOp, 'kind'>): OutboxOp => ({
  opId: id(),
  userId: 'u1',
  entityId: 'm1',
  setupId: 's1',
  arrowSetId: 'a1',
  body: {},
  base: null,
  baseVersion: null,
  createdAt: AT,
  status: 'pending',
  attempts: 0,
  ...over,
});
const FIELDS = { distanceM: 18, scaleValueMm: 20, note: null, measuredAt: AT };
const create = (over: Partial<OutboxOp> = {}) =>
  op({ kind: 'mark.create', body: { ...FIELDS }, ...over });
const update = (body: OutboxOp['body'], over: Partial<OutboxOp> = {}) =>
  op({ kind: 'mark.update', body, base: { ...FIELDS }, baseVersion: 1, ...over });
const remove = (over: Partial<OutboxOp> = {}) =>
  op({ kind: 'mark.delete', base: { ...FIELDS }, baseVersion: 1, ...over });
const restore = (over: Partial<OutboxOp> = {}) =>
  op({ kind: 'mark.restore', base: { ...FIELDS }, ...over });
const queue = (...ops: OutboxOp[]) => ops.reduce<OutboxOp[]>(enqueue, []);
const refused = (code: string, params = {}): SendResult => ({
  kind: 'blocked',
  error: { code, messageKey: 'x', params },
});

describe('folding', () => {
  it('sends a mark written and corrected once, with its last value', () => {
    const ops = queue(create(), update({ scaleValueMm: 25 }));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      kind: 'mark.create',
      body: { distanceM: 18, scaleValueMm: 25 },
    });
  });

  it('keeps what the archer saw first when they edit twice', () => {
    const second = update({ note: 'wind' }, { base: { ...FIELDS, scaleValueMm: 25 } });
    const ops = queue(update({ scaleValueMm: 25 }), second);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      opId: second.opId,
      body: { scaleValueMm: 25, note: 'wind' },
      base: FIELDS,
    });
  });

  it('forgets a mark created and deleted, and a deletion that was undone', () => {
    expect(queue(create(), remove())).toEqual([]);
    expect(queue(remove(), restore())).toEqual([]);
    expect(queue(restore(), remove())).toEqual([]);
  });

  it('sends the last windage only', () => {
    const windage = (windageMm: number | null, before: number | null) =>
      op({
        kind: 'setup.windage',
        entityId: 's1',
        arrowSetId: null,
        body: { windageMm },
        base: { windageMm: before },
      });
    const ops = queue(windage(2, null), windage(3, 2));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ body: { windageMm: 3 }, base: { windageMm: null } });
  });

  it.each([
    ['create + edit', create({ attempts: 1 }), update({ scaleValueMm: 25 })],
    ['edit + edit', update({ note: 'a' }, { attempts: 1 }), update({ note: 'b' })],
    ['create + delete', create({ status: 'sending', attempts: 1 }), remove()],
    ['delete + undo', remove({ attempts: 1 }), restore()],
  ])('never folds into one the server may have: %s', (_name, sent, next) => {
    expect(queue(sent, next)).toEqual([sent, next]);
  });

  it('keeps its turn when it takes a distance another mark has just left', () => {
    const ops = queue(
      create({ entityId: 'a' }),
      remove({ entityId: 'b' }),
      update({ distanceM: 30 }, { entityId: 'a' }),
    );
    expect(ops.map((o) => o.kind)).toEqual(['mark.create', 'mark.delete', 'mark.update']);
  });
});

describe('answers', () => {
  it('gives the next op of the mark the version the server left', () => {
    const first = create({ attempts: 1 });
    const ops = settle(queue(first, update({ note: 'a' }, { baseVersion: null })), first.opId, {
      kind: 'applied',
      version: 4,
    });
    expect(ops).toEqual([expect.objectContaining({ kind: 'mark.update', baseVersion: 4 })]);
  });

  it('remembers that it was sent, and goes back in line after a failure', () => {
    const first = create();
    const sending = markSending([first], first.opId);
    expect(sending[0]).toMatchObject({ status: 'sending', attempts: 1 });
    const back = settle(sending, first.opId, { kind: 'retry' });
    expect(back[0]).toMatchObject({ status: 'pending', attempts: 1 });
    expect(nextToSend(back)?.opId).toBe(first.opId);
  });

  it('does not let a refused mark stop the others, only what was done to it', () => {
    const bad = create({ entityId: 'a', attempts: 1 });
    const good = create({ entityId: 'b' });
    const ops = settle([bad, good], bad.opId, refused('SM-MARK-422-001'));
    expect(ops[0]).toMatchObject({ status: 'blocked', error: { code: 'SM-MARK-422-001' } });
    expect(nextToSend(ops)?.opId).toBe(good.opId);
    expect(nextToSend([ops[0] as OutboxOp, update({}, { entityId: 'a' })])).toBeUndefined();
  });

  it('tries again when the archer had already corrected what was refused', () => {
    const bad = create({ attempts: 1 });
    const ops = settle(
      queue(bad, update({ scaleValueMm: 25 })),
      bad.opId,
      refused('SM-MARK-422-001'),
    );
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: 'mark.create', status: 'pending', attempts: 0 });
    expect(ops[0]?.body.scaleValueMm).toBe(25);
    expect(ops[0]?.opId).not.toBe(bad.opId);
    expect(ops[0]).not.toHaveProperty('error');
  });

  it('ignores an answer about an op that is gone', () => {
    const ops = [create()];
    expect(settle(ops, 'gone', { kind: 'retry' })).toEqual(ops);
  });
});

describe('what the archer chooses', () => {
  const blocked = (base: OutboxOp, code: string, more: Partial<OutboxOp> = {}): OutboxOp => ({
    ...base,
    status: 'blocked',
    attempts: 1,
    error: { code, messageKey: 'x', params: {} },
    ...more,
  });

  it('drops everything done to the mark with "theirs", and nothing else', () => {
    const bad = blocked(update({ note: 'a' }), 'SM-CORE-412-001');
    const other = create({ entityId: 'other' });
    expect(resolveOp([bad, other], bad.opId, 'theirs', id)).toEqual([other]);
  });

  it('sends "mine" on top of what the server has', () => {
    const server = { version: 7, values: { ...FIELDS, scaleValueMm: 30 } };
    const bad = blocked(update({ scaleValueMm: 25 }), 'SM-CORE-412-001', { server });
    const [again] = resolveOp([bad], bad.opId, 'mine', id);
    expect(again).toMatchObject({
      status: 'pending',
      attempts: 0,
      baseVersion: 7,
      base: server.values,
      body: { scaleValueMm: 25 },
    });
    expect(again?.opId).not.toBe(bad.opId);
  });

  const taken = { code: 'SM-MARK-409-001', messageKey: 'x', params: { existingMarkId: 'x9' } };

  it('gives a new mark to the one that already has the distance', () => {
    const bad = blocked(create(), taken.code, { error: taken });
    const [again, ...rest] = resolveOp([bad], bad.opId, 'mine', id);
    expect(rest).toEqual([]);
    expect(again).toMatchObject({ kind: 'mark.update', entityId: 'x9', baseVersion: null });
    expect(again?.body).toEqual({ scaleValueMm: 20, note: null, measuredAt: AT });
  });

  it('takes the other mark away when this one moves to its distance', () => {
    const bad = blocked(update({ distanceM: 30 }), taken.code, { error: taken });
    const ops = resolveOp([bad], bad.opId, 'mine', id);
    expect(ops.map((o) => [o.kind, o.entityId])).toEqual([
      ['mark.delete', 'x9'],
      ['mark.update', 'm1'],
    ]);
  });

  it('makes a new mark out of an edit whose mark was deleted elsewhere', () => {
    const bad = blocked(update({ scaleValueMm: 25 }), 'SM-CORE-404-002');
    const [again] = resolveOp([bad], bad.opId, 'mine', id);
    expect(again).toMatchObject({ kind: 'mark.create', body: { ...FIELDS, scaleValueMm: 25 } });
    expect(again?.entityId).not.toBe('m1');
  });

  it('leaves an op that is not refused alone', () => {
    const ops = [create()];
    expect(resolveOp(ops, ops[0]?.opId ?? '', 'theirs', id)).toEqual(ops);
  });
});

// ------------------------------------------------------------------- any order of events

/** The rules of the API that the order of the queue could break. */
class Server {
  readonly live = new Map<string, Mark>();
  readonly trash = new Map<string, Mark>();

  apply(sent: OutboxOp): SendResult {
    const current = this.live.get(sent.entityId);
    const free = (d: number, self: string) =>
      ![...this.live.values()].some((m) => m.distanceM === d && m.id !== self);
    if (sent.kind === 'mark.restore') {
      const mark = this.trash.get(sent.entityId);
      if (mark === undefined) throw new Error('restores a mark that is not in the trash');
      if (!free(mark.distanceM, mark.id)) throw new Error('restores onto a taken distance');
      this.trash.delete(mark.id);
      this.live.set(mark.id, { ...mark, version: mark.version + 1 });
      return { kind: 'applied', version: mark.version + 1 };
    }
    if (sent.kind === 'mark.create') {
      if (current !== undefined || this.trash.has(sent.entityId)) throw new Error('repeats an id');
      const [mark] = applyToMarks([], [sent]);
      if (mark === undefined || !free(mark.distanceM, mark.id)) throw new Error('taken distance');
      this.live.set(mark.id, { ...mark, version: 1 });
      return { kind: 'applied', version: 1 };
    }
    if (current === undefined) throw new Error(`${sent.kind} of a mark that is not there`);
    if (sent.baseVersion !== current.version) throw new Error('wrong version');
    if (sent.kind === 'mark.delete') {
      this.live.delete(current.id);
      this.trash.set(current.id, { ...current, version: current.version + 1 });
      return { kind: 'applied' };
    }
    const next = { ...current, ...sent.body, version: current.version + 1 } as Mark;
    if (!free(next.distanceM, next.id)) throw new Error('moves onto a taken distance');
    this.live.set(next.id, next);
    return { kind: 'applied', version: next.version };
  }
}

const shown = (marks: readonly Mark[]) =>
  marks
    .map((mark) => ({ id: mark.id, ...fieldsOf(mark) }))
    .sort((a, b) => a.distanceM - b.distanceM);

describe('any order of actions and answers', () => {
  const action = fc.oneof(
    fc.record({ do: fc.constant('create'), d: fc.integer({ min: 1, max: 6 }), v: fc.nat(99) }),
    fc.record({ do: fc.constant('move'), pick: fc.nat(9), d: fc.integer({ min: 1, max: 6 }) }),
    fc.record({ do: fc.constant('edit'), pick: fc.nat(9), v: fc.nat(99) }),
    fc.record({ do: fc.constant('delete'), pick: fc.nat(9) }),
    fc.record({ do: fc.constant('undo'), pick: fc.nat(9) }),
    fc.record({ do: fc.constant('send') }),
    fc.record({ do: fc.constant('cut') }),
  );
  type Action = { do: string; d?: number; v?: number; pick?: number };

  it('shows what the archer did at every step, and the server ends with exactly that', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 40, size: 'max' }), (actions: Action[]) => {
        const server = new Server();
        let ops: OutboxOp[] = [];
        /** What the archer believes: every action applied at once, nothing else. */
        const mine = new Map<string, Mark>();
        const deleted: { mark: Mark; neverSent: boolean }[] = [];
        const onScreen = () => applyToMarks([...server.live.values()], ops);

        const add = (o: NewOp) =>
          (ops = enqueue(ops, {
            ...o,
            opId: id(),
            userId: 'u1',
            createdAt: AT,
            status: 'pending',
            attempts: 0,
          }));
        const about = (mark: Mark) => ({
          entityId: mark.id,
          setupId: 's1',
          arrowSetId: 'a1',
          base: fieldsOf(mark),
          baseVersion: server.live.get(mark.id)?.version ?? null,
        });
        const taken = (d: number) => [...mine.values()].some((m) => m.distanceM === d);
        const send = () => {
          const next = nextToSend(ops);
          if (next === undefined) return false;
          ops = markSending(ops, next.opId);
          ops = settle(ops, next.opId, server.apply(ops.find((o) => o.opId === next.opId) ?? next));
          return true;
        };
        const newMark = (entityId: string, fields: ReturnType<typeof fieldsOf>) => {
          add({
            kind: 'mark.create',
            entityId,
            setupId: 's1',
            arrowSetId: 'a1',
            body: fields,
            base: null,
            baseVersion: null,
          });
          const made = onScreen().find((m) => m.id === entityId);
          if (made === undefined) throw new Error('the new mark is not on screen');
          mine.set(entityId, made);
        };

        for (const { do: what, d = 1, v = 0, pick = 0 } of actions) {
          const target = [...mine.values()][pick % Math.max(1, mine.size)];
          if (what === 'create' && !taken(d)) {
            newMark(id(), { distanceM: d, scaleValueMm: v, note: null, measuredAt: AT });
          } else if (what === 'move' && target !== undefined && !taken(d)) {
            add({ kind: 'mark.update', body: { distanceM: d }, ...about(target) });
            mine.set(target.id, { ...target, distanceM: d });
          } else if (what === 'edit' && target !== undefined) {
            add({ kind: 'mark.update', body: { scaleValueMm: v }, ...about(target) });
            mine.set(target.id, { ...target, scaleValueMm: v });
          } else if (what === 'delete' && target !== undefined) {
            add({ kind: 'mark.delete', body: {}, ...about(target) });
            mine.delete(target.id);
            const gone = !ops.some((o) => o.entityId === target.id) && !server.live.has(target.id);
            deleted.push({ mark: target, neverSent: gone && !server.trash.has(target.id) });
          } else if (what === 'undo') {
            const last = deleted.pop();
            if (last === undefined || taken(last.mark.distanceM)) continue;
            if (last.neverSent) newMark(last.mark.id, fieldsOf(last.mark));
            else {
              add({ kind: 'mark.restore', body: {}, ...about(last.mark) });
              mine.set(last.mark.id, last.mark);
            }
          } else if (what === 'send') send();
          else if (what === 'cut') {
            // The request left and no answer came: it stays, and may not be folded any more.
            const next = nextToSend(ops);
            if (next !== undefined) {
              ops = settle(markSending(ops, next.opId), next.opId, { kind: 'retry' });
            }
          }
          // Compared as text first: `toEqual` some thirty thousand times was most of the time spent.
          const seen = shown(onScreen());
          const believed = shown([...mine.values()]);
          if (JSON.stringify(seen) !== JSON.stringify(believed)) expect(seen).toEqual(believed);
        }

        while (send());
        expect(shown([...server.live.values()])).toEqual(shown([...mine.values()]));
      }),
      { numRuns: 1500 },
    );
    // Under a second here, but a busy CI runner has taken ten times that.
  }, 20_000);
});
