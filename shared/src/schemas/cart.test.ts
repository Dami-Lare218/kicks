import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import {
  addCartItemSchema,
  CART_ITEM_STATUSES,
  cartItemKeySchema,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  objectIdSchema,
  updateCartItemSchema,
} from './cart.js';

const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';

/** The messages for one field of a failed parse; empty when that field is valid. */
function fieldMessages(schema: z.ZodType, input: unknown, field: string): string[] {
  const result = schema.safeParse(input);
  if (result.success) {
    return [];
  }
  const errors: Record<string, string[] | undefined> = z.flattenError(result.error).fieldErrors;
  return errors[field] ?? [];
}

describe('cart limits', () => {
  it('allows up to 10 pairs of one size and 20 lines per cart', () => {
    expect(MAX_LINE_QUANTITY).toBe(10);
    expect(MAX_CART_LINES).toBe(20);
  });

  it('lists the four line statuses', () => {
    expect(CART_ITEM_STATUSES).toEqual(['available', 'exceeds-stock', 'sold-out', 'unavailable']);
  });
});

describe('objectIdSchema', () => {
  it('accepts a 24-character hex ID in either case', () => {
    expect(objectIdSchema.safeParse(PRODUCT_ID).success).toBe(true);
    expect(objectIdSchema.safeParse(PRODUCT_ID.toUpperCase()).success).toBe(true);
  });

  it.each([
    ['too short', '64b7f0c2a1b2'],
    ['too long', `${PRODUCT_ID}0`],
    ['non-hex characters', 'zzb7f0c2a1b2c3d4e5f60718'],
    ['an empty string', ''],
    ['a query operator object', { $ne: null }],
    ['a number', 123],
  ])('rejects %s', (_label, value) => {
    expect(objectIdSchema.safeParse(value).success).toBe(false);
  });
});

describe('addCartItemSchema', () => {
  it('accepts a product, size and quantity', () => {
    expect(addCartItemSchema.parse({ productId: PRODUCT_ID, size: 42, quantity: 2 })).toEqual({
      productId: PRODUCT_ID,
      size: 42,
      quantity: 2,
    });
  });

  it('defaults the quantity to 1', () => {
    expect(addCartItemSchema.parse({ productId: PRODUCT_ID, size: 40 }).quantity).toBe(1);
  });

  it('strips unknown keys such as a client-supplied user or price', () => {
    const parsed = addCartItemSchema.parse({
      productId: PRODUCT_ID,
      size: 40,
      user: '64b7f0c2a1b2c3d4e5f60799',
      price: 1,
    });
    expect(parsed).toEqual({ productId: PRODUCT_ID, size: 40, quantity: 1 });
  });

  it('rejects a malformed product ID with a readable message', () => {
    expect(
      fieldMessages(addCartItemSchema, { productId: 'not-an-id', size: 40 }, 'productId'),
    ).toEqual(['Choose a valid product']);
  });

  it('rejects a missing product ID', () => {
    expect(fieldMessages(addCartItemSchema, { size: 40 }, 'productId')).not.toHaveLength(0);
  });

  it.each([
    ['missing', undefined],
    ['zero', 0],
    ['negative', -1],
    ['a decimal', 40.5],
    ['above 60', 61],
    ['a string', '40'],
  ])('rejects a size that is %s', (_label, size) => {
    expect(fieldMessages(addCartItemSchema, { productId: PRODUCT_ID, size }, 'size')).toContain(
      'Choose a valid size',
    );
  });

  it('accepts the size bounds 1 and 60', () => {
    expect(addCartItemSchema.safeParse({ productId: PRODUCT_ID, size: 1 }).success).toBe(true);
    expect(addCartItemSchema.safeParse({ productId: PRODUCT_ID, size: 60 }).success).toBe(true);
  });

  it('rejects a quantity of 0', () => {
    expect(
      fieldMessages(
        addCartItemSchema,
        { productId: PRODUCT_ID, size: 40, quantity: 0 },
        'quantity',
      ),
    ).toEqual(['Quantity must be at least 1']);
  });

  it('rejects a quantity above 10', () => {
    expect(
      fieldMessages(
        addCartItemSchema,
        { productId: PRODUCT_ID, size: 40, quantity: 11 },
        'quantity',
      ),
    ).toEqual(['You can have up to 10 pairs of one size']);
  });

  it('rejects a decimal quantity', () => {
    expect(
      fieldMessages(
        addCartItemSchema,
        { productId: PRODUCT_ID, size: 40, quantity: 1.5 },
        'quantity',
      ),
    ).toEqual(['Quantity must be a whole number']);
  });
});

describe('updateCartItemSchema', () => {
  it('accepts quantities from 1 to 10', () => {
    expect(updateCartItemSchema.safeParse({ quantity: 1 }).success).toBe(true);
    expect(updateCartItemSchema.safeParse({ quantity: 10 }).success).toBe(true);
  });

  it('requires a quantity', () => {
    expect(fieldMessages(updateCartItemSchema, {}, 'quantity')).not.toHaveLength(0);
  });

  it.each([0, 11, 2.5, '3'])('rejects the quantity %p', (quantity) => {
    expect(updateCartItemSchema.safeParse({ quantity }).success).toBe(false);
  });

  it('strips unknown keys', () => {
    expect(updateCartItemSchema.parse({ quantity: 2, size: 44 })).toEqual({ quantity: 2 });
  });
});

describe('cartItemKeySchema', () => {
  it('parses path params, converting the size to a number', () => {
    expect(cartItemKeySchema.parse({ productId: PRODUCT_ID, size: '42' })).toEqual({
      productId: PRODUCT_ID,
      size: 42,
    });
  });

  it.each([
    ['a non-numeric size', 'abc'],
    ['a decimal size', '42.5'],
    ['a signed size', '-42'],
    ['a size with spaces', ' 42'],
    ['a four-digit size', '1000'],
    ['a size of 0', '0'],
    ['a size above 60', '61'],
  ])('rejects %s', (_label, size) => {
    expect(cartItemKeySchema.safeParse({ productId: PRODUCT_ID, size }).success).toBe(false);
  });

  it('rejects a malformed product ID', () => {
    expect(cartItemKeySchema.safeParse({ productId: 'abc', size: '42' }).success).toBe(false);
  });
});
