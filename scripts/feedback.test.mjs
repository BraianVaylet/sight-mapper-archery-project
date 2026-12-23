import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { printable, report } from './feedback.mjs';

const row = (day, message, extra = {}) => ({
  createdAt: new Date(`2027-01-${day}T10:30:00Z`),
  appVersion: '0.2.0',
  message,
  ...extra,
});

describe('the comments of the archers (F1-48)', () => {
  it('lists them oldest first, with the date and the version, and counts them', () => {
    assert.equal(
      report([row('12', 'Falta el zurdo'), row('10', 'No abre\nen mi telefono')]),
      [
        '2027-01-10 10:30 UTC · v0.2.0',
        '  No abre',
        '  en mi telefono',
        '',
        '2027-01-12 10:30 UTC · v0.2.0',
        '  Falta el zurdo',
        '',
        'Comentarios: 2',
      ].join('\n'),
    );
  });

  it('says so when there are none', () => {
    assert.equal(report([]), 'Sin comentarios.');
  });

  it('never prints who wrote it', () => {
    assert.doesNotMatch(
      report([row('10', 'Hola', { userId: 'user-1', _id: 'id-1' })]),
      /user-1|id-1/,
    );
  });

  it('cannot rewrite the terminal: escapes, carriage returns and hidden marks go', () => {
    const hostile = 'a\u001b[2Jb\u001b]0;title\u0007c\rd\u202ee\u0000f\u009bg';
    assert.equal(printable(hostile), 'a[2Jb]0;titlec\ndefg');
    assert.equal(printable('línea ñ 🏹\notra'), 'línea ñ 🏹\notra');
  });
});
