import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compare, indexText } from './check-restore.mjs';

const id = { v: 2, key: { _id: 1 }, name: '_id_' };
const byUser = { v: 2, key: { userId: 1, createdAt: -1 }, name: 'user_created' };
const ttl = { v: 2, key: { expiresAt: 1 }, name: 'expires_ttl', expireAfterSeconds: 0 };

const marks = (count, indexes = [id, byUser]) => ({ marks: { count, indexes } });

describe('a restored backup against its source (F0-20)', () => {
  it('is the same when every count and index is, whatever the order of the indexes', () => {
    const { same, text } = compare(marks(12), marks(12, [byUser, id]));
    assert.equal(same, true);
    assert.match(text, /igual {5}marks: 12 -> 12/);
  });

  it('says which collection lost documents', () => {
    const { same, text } = compare(marks(12), marks(11));
    assert.equal(same, false);
    assert.match(text, /DISTINTO {2}marks: 12 -> 11 \(conteo\)/);
  });

  it('notices a missing collection and one that should not be there', () => {
    const missing = compare({ ...marks(1), setups: { count: 0, indexes: [id] } }, marks(1));
    assert.equal(missing.same, false);
    assert.match(missing.text, /setups: falta/);
    const extra = compare(marks(1), { ...marks(1), old: { count: 3, indexes: [id] } });
    assert.equal(extra.same, false);
    assert.match(extra.text, /old: sobra/);
  });

  it('notices an index that is missing or that lost a rule', () => {
    assert.equal(compare(marks(1), marks(1, [id])).same, false);
    const unique = { ...byUser, unique: true };
    assert.equal(compare(marks(1, [id, unique]), marks(1)).same, false);
  });

  it('does not count what MongoDB expires by itself, but does check its indexes', () => {
    const before = { ...marks(1), session: { count: 9, indexes: [id, ttl] } };
    const after = (indexes) => ({ ...marks(1), session: { count: 4, indexes } });
    assert.equal(compare(before, after([id, ttl])).same, true);
    assert.equal(compare(before, after([id])).same, false);
  });

  it('does not call two empty databases a proof', () => {
    assert.equal(compare({}, {}).same, false);
    assert.equal(compare(marks(0), marks(0)).same, false);
  });

  it('reads an index by its name, keys in order and rules, not by its version', () => {
    assert.equal(indexText(byUser), indexText({ ...byUser, v: 1, unique: false }));
    assert.notEqual(indexText(byUser), indexText({ ...byUser, key: { createdAt: -1, userId: 1 } }));
  });
});
