import { describe, expect, it } from '@jest/globals';

import { flutterwaveAmountToKobo, koboToFlutterwaveAmount } from './flutterwave-amount.js';

// These tests pin the documented, still unverified assumption that Flutterwave's
// NGN amounts are in naira. If the sandbox shows kobo, the constant in
// flutterwave-amount.ts and these expectations change together.
describe('koboToFlutterwaveAmount', () => {
  it('sends the order total to Flutterwave in naira', () => {
    expect(koboToFlutterwaveAmount(8_500_000)).toBe(85_000);
    expect(koboToFlutterwaveAmount(10_000)).toBe(100);
    expect(koboToFlutterwaveAmount(0)).toBe(0);
  });

  it('refuses a total that is not a whole number of naira instead of rounding it', () => {
    expect(() => koboToFlutterwaveAmount(8_500_050)).toThrow(
      'Order total must be a whole number of naira for Flutterwave.',
    );
  });

  it.each([-100, 1.5, Number.NaN])('refuses %p kobo', (kobo) => {
    expect(() => koboToFlutterwaveAmount(kobo)).toThrow(
      'Order total must be a whole, non-negative number of kobo.',
    );
  });
});

describe('flutterwaveAmountToKobo', () => {
  it('converts a reported naira amount back to whole kobo', () => {
    expect(flutterwaveAmountToKobo(85_000)).toBe(8_500_000);
  });

  it('rounds fractional naira to the nearest kobo', () => {
    expect(flutterwaveAmountToKobo(84_999.99)).toBe(8_499_999);
    expect(flutterwaveAmountToKobo(0.1 + 0.2)).toBe(30);
  });

  it('round-trips every whole-naira total', () => {
    for (const kobo of [100, 1_000_000, 8_500_000, 123_456_700]) {
      expect(flutterwaveAmountToKobo(koboToFlutterwaveAmount(kobo))).toBe(kobo);
    }
  });
});
