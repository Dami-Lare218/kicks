import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import {
  NIGERIAN_STATES,
  placeOrderSchema,
  shippingAddressSchema,
  verifyPaymentSchema,
} from './checkout.js';

const CHECKOUT_KEY = '0b9f4c3e-6a7d-4f1e-9c2b-1a2b3c4d5e6f';

const ADDRESS = {
  fullName: 'Ada Obi',
  phone: '0803 123 4567',
  addressLine1: '12 Allen Avenue',
  city: 'Ikeja',
  state: 'Lagos',
};

/** The messages for one field of a failed parse; empty when that field is valid. */
function fieldMessages(schema: z.ZodType, input: unknown, field: string): string[] {
  const result = schema.safeParse(input);
  if (result.success) {
    return [];
  }
  const errors: Record<string, string[] | undefined> = z.flattenError(result.error).fieldErrors;
  return errors[field] ?? [];
}

describe('NIGERIAN_STATES', () => {
  it('lists the 36 states and the Federal Capital Territory once each', () => {
    expect(NIGERIAN_STATES).toHaveLength(37);
    expect(new Set(NIGERIAN_STATES).size).toBe(37);
    expect(NIGERIAN_STATES).toContain('Federal Capital Territory');
  });
});

describe('shippingAddressSchema', () => {
  it('accepts a complete address, trimming text and removing spaces from the phone', () => {
    expect(
      shippingAddressSchema.parse({ ...ADDRESS, fullName: '  Ada Obi ', city: ' Ikeja ' }),
    ).toEqual({ ...ADDRESS, phone: '08031234567' });
  });

  it.each(['08031234567', '+2348031234567', '0701 234 5678', '09012345678', '08112345678'])(
    'accepts the Nigerian mobile number %p',
    (phone) => {
      expect(fieldMessages(shippingAddressSchema, { ...ADDRESS, phone }, 'phone')).toEqual([]);
    },
  );

  it.each(['0803123456', '080312345678', '06031234567', '08231234567', '+447911123456', 'abc'])(
    'rejects %p as a Nigerian mobile number',
    (phone) => {
      expect(fieldMessages(shippingAddressSchema, { ...ADDRESS, phone }, 'phone')).toEqual([
        'Enter a Nigerian mobile number, for example 0803 123 4567',
      ]);
    },
  );

  it.each([
    ['fullName', 'Enter the full name for delivery'],
    ['addressLine1', 'Enter the street address'],
    ['city', 'Enter the city or town'],
  ])('requires %s', (field, message) => {
    expect(fieldMessages(shippingAddressSchema, { ...ADDRESS, [field]: '   ' }, field)).toEqual([
      message,
    ]);
  });

  it('rejects a state that is not Nigerian', () => {
    expect(fieldMessages(shippingAddressSchema, { ...ADDRESS, state: 'London' }, 'state')).toEqual([
      'Choose a state',
    ]);
  });

  it('drops an empty second address line', () => {
    const parsed = shippingAddressSchema.parse({ ...ADDRESS, addressLine2: '   ' });
    expect(parsed.addressLine2).toBeUndefined();
  });

  it('keeps a filled second address line', () => {
    expect(shippingAddressSchema.parse({ ...ADDRESS, addressLine2: ' Flat 3 ' }).addressLine2).toBe(
      'Flat 3',
    );
  });

  it('rejects text over its length limit', () => {
    expect(
      fieldMessages(shippingAddressSchema, { ...ADDRESS, fullName: 'a'.repeat(81) }, 'fullName'),
    ).toEqual(['Name must be at most 80 characters']);
  });

  it('strips unknown keys', () => {
    expect(shippingAddressSchema.parse({ ...ADDRESS, admin: true })).not.toHaveProperty('admin');
  });
});

describe('placeOrderSchema', () => {
  const VALID = { checkoutKey: CHECKOUT_KEY, shippingAddress: ADDRESS, paymentMethod: 'cod' };

  it.each(['cod', 'flutterwave'])('accepts the %s payment method', (paymentMethod) => {
    expect(placeOrderSchema.safeParse({ ...VALID, paymentMethod }).success).toBe(true);
  });

  it('rejects any other payment method', () => {
    expect(
      fieldMessages(placeOrderSchema, { ...VALID, paymentMethod: 'stripe' }, 'paymentMethod'),
    ).toEqual(['Choose a payment method']);
  });

  it('requires a UUID checkout key', () => {
    expect(
      fieldMessages(placeOrderSchema, { ...VALID, checkoutKey: 'abc' }, 'checkoutKey'),
    ).toEqual(['Refresh the page and try again']);
  });

  it('never accepts prices, totals or items from the client', () => {
    const parsed = placeOrderSchema.parse({
      ...VALID,
      total: 1,
      items: [{ productId: 'x', unitPrice: 1 }],
    });
    expect(parsed).not.toHaveProperty('total');
    expect(parsed).not.toHaveProperty('items');
  });
});

describe('verifyPaymentSchema', () => {
  it('accepts the redirect hints, both optional', () => {
    expect(verifyPaymentSchema.parse({})).toEqual({});
    expect(
      verifyPaymentSchema.parse({ transactionId: '4815162', redirectStatus: ' successful ' }),
    ).toEqual({ transactionId: '4815162', redirectStatus: 'successful' });
  });

  it.each(['abc', '12a', '1'.repeat(21), '{"$ne":null}'])(
    'rejects the transaction ID %p',
    (transactionId) => {
      expect(fieldMessages(verifyPaymentSchema, { transactionId }, 'transactionId')).toEqual([
        'Invalid transaction',
      ]);
    },
  );

  it('rejects an over-long redirect status', () => {
    expect(verifyPaymentSchema.safeParse({ redirectStatus: 'x'.repeat(33) }).success).toBe(false);
  });
});
