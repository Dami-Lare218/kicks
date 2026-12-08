import { describe, expect, it } from '@jest/globals';

import type { ProductDetailSize } from '@kicks/shared';

import { getRestorableSize, productReturnPath } from './restorable-size';

/** Stride Runner 2 style sizes: 39 and 42 sold out, 41 low stock. */
const SIZES: ProductDetailSize[] = [
  { size: 39, inStock: false, lowStock: false },
  { size: 40, inStock: true, lowStock: false },
  { size: 41, inStock: true, lowStock: true },
  { size: 42, inStock: false, lowStock: false },
];

function restore(search: string, sizes: ProductDetailSize[] = SIZES): number | null {
  return getRestorableSize(new URLSearchParams(search), sizes);
}

describe('getRestorableSize', () => {
  it('restores a size the product has in stock', () => {
    expect(restore('size=40')).toBe(40);
  });

  it('restores a low-stock size, which is still in stock', () => {
    expect(restore('size=41')).toBe(41);
  });

  it('ignores other query parameters', () => {
    expect(restore('ref=email&size=40')).toBe(40);
  });

  it('rejects a size that has sold out', () => {
    expect(restore('size=42')).toBeNull();
  });

  it('rejects a size the product does not have', () => {
    expect(restore('size=99')).toBeNull();
  });

  it('rejects any size for a product without sizes', () => {
    expect(restore('size=40', [])).toBeNull();
  });

  it('selects nothing when there is no size parameter', () => {
    expect(restore('')).toBeNull();
  });

  it('rejects a repeated size parameter, even when both values are valid', () => {
    expect(restore('size=40&size=41')).toBeNull();
  });

  it.each([
    ['an empty value', 'size='],
    ['letters', 'size=abc'],
    ['a decimal', 'size=40.5'],
    ['a negative number', 'size=-40'],
    ['a plus sign', 'size=%2B40'],
    ['surrounding spaces', 'size=%2040%20'],
    ['a number followed by text', 'size=40abc'],
    ['an exponent', 'size=4e1'],
    ['a hexadecimal number', 'size=0x28'],
    ['more than three digits', 'size=0040'],
    ['a script', 'size=%3Cscript%3E'],
  ])('rejects %s', (_label, search) => {
    expect(restore(search)).toBeNull();
  });

  it('accepts a leading zero only when it still names a real in-stock size', () => {
    // "040" is a plain whole number (40); it is still checked against the product.
    expect(restore('size=040')).toBe(40);
  });
});

describe('productReturnPath', () => {
  it('builds the local product path with the chosen size', () => {
    expect(productReturnPath('stride-runner-2', 40)).toBe('/products/stride-runner-2?size=40');
  });

  it('round-trips through getRestorableSize', () => {
    const path = productReturnPath('stride-runner-2', 41);
    const search = path.slice(path.indexOf('?'));

    expect(restore(search)).toBe(41);
  });
});
