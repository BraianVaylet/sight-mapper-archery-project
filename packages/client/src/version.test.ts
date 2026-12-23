import { expect, it } from 'vitest';
import { isOlder } from './version.js';

it.each([
  ['0.1.0', '0.1.0', false],
  ['0.1.0', '0.1.1', true],
  ['0.1.9', '0.2.0', true],
  ['0.9.9', '1.0.0', true],
  ['1.0.0', '0.9.9', false],
  // Numbers, not text.
  ['0.10.0', '0.9.0', false],
  ['0.9.0', '0.10.0', true],
  // The commit says nothing about the age.
  ['0.1.0+4d5db01', '0.1.0', false],
  ['0.1.0+4d5db01', '0.2.0', true],
  // Not a version: nobody is locked out by a build with a strange name.
  ['dev', '9.9.9', false],
  ['0.1.0', 'soon', false],
])('isOlder(%s, %s) is %s', (version, minimum, expected) => {
  expect(isOlder(version, minimum)).toBe(expected);
});
