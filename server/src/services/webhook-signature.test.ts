import { describe, expect, it } from '@jest/globals';

import { isValidFlutterwaveSignature } from './webhook-signature.js';

/** A test-only value; never a real secret hash. */
const SECRET = 'unit-test-webhook-hash';

describe('isValidFlutterwaveSignature', () => {
  it('accepts the exact secret hash', () => {
    expect(isValidFlutterwaveSignature(SECRET, SECRET)).toBe(true);
  });

  it.each([
    ['a different value', 'another-hash'],
    ['a different case', SECRET.toUpperCase()],
    ['a prefix of the secret', SECRET.slice(0, -1)],
    ['the secret with extra characters', `${SECRET}x`],
    ['an empty header', ''],
  ])('rejects %s', (_label, header) => {
    expect(isValidFlutterwaveSignature(header, SECRET)).toBe(false);
  });

  it('rejects a missing header', () => {
    expect(isValidFlutterwaveSignature(undefined, SECRET)).toBe(false);
  });

  it('rejects everything when no secret is configured', () => {
    expect(isValidFlutterwaveSignature('', '')).toBe(false);
    expect(isValidFlutterwaveSignature('anything', '')).toBe(false);
  });
});
