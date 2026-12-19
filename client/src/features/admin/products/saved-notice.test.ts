import { describe, expect, it } from '@jest/globals';

import type { AdminProduct } from '@kicks/shared';

import { readSavedNotice, savedNotice } from './saved-notice';

const PRODUCT = { name: 'Lagos Pacer' } as AdminProduct;

describe('savedNotice', () => {
  it('names the product and what happened', () => {
    expect(savedNotice(PRODUCT, true)).toEqual({ notice: 'Lagos Pacer added.' });
    expect(savedNotice(PRODUCT, false)).toEqual({ notice: 'Changes to Lagos Pacer saved.' });
  });
});

describe('readSavedNotice', () => {
  it('reads the notice back from router state', () => {
    expect(readSavedNotice({ notice: 'Lagos Pacer added.' })).toBe('Lagos Pacer added.');
  });

  it('ignores missing or malformed state', () => {
    expect(readSavedNotice(null)).toBeNull();
    expect(readSavedNotice(undefined)).toBeNull();
    expect(readSavedNotice({ from: '/admin' })).toBeNull();
    expect(readSavedNotice({ notice: 42 })).toBeNull();
  });
});
