import { describe, expect, it } from '@jest/globals';

import { koboToNaira, nairaToKobo, STORE_CURRENCY } from './currency.js';

describe('nairaToKobo', () => {
  it('converts whole naira to kobo', () => {
    expect(nairaToKobo(85_000)).toBe(8_500_000);
  });

  it('keeps zero as zero', () => {
    expect(nairaToKobo(0)).toBe(0);
  });

  it('converts naira with kobo after the point', () => {
    expect(nairaToKobo(12.5)).toBe(1_250);
    expect(nairaToKobo(0.01)).toBe(1);
  });

  it('rounds floating-point noise to a whole number of kobo', () => {
    const naira = 0.1 + 0.2;

    expect(nairaToKobo(naira)).toBe(30);
    expect(Number.isInteger(nairaToKobo(19.99))).toBe(true);
    expect(nairaToKobo(19.99)).toBe(1_999);
  });

  it('rounds a fraction of a kobo to the nearest kobo', () => {
    expect(nairaToKobo(1.234)).toBe(123);
    expect(nairaToKobo(1.236)).toBe(124);
  });

  it('leaves a negative amount negative, for the schemas to reject', () => {
    expect(nairaToKobo(-5)).toBe(-500);
  });

  it('returns NaN and infinities unchanged', () => {
    expect(nairaToKobo(Number.NaN)).toBeNaN();
    expect(nairaToKobo(Number.POSITIVE_INFINITY)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('koboToNaira', () => {
  it('converts kobo to naira using the store minor unit', () => {
    expect(STORE_CURRENCY.minorUnit).toBe(100);
    expect(koboToNaira(8_500_000)).toBe(85_000);
    expect(koboToNaira(1_250)).toBe(12.5);
    expect(koboToNaira(0)).toBe(0);
  });

  it('round-trips with nairaToKobo', () => {
    for (const kobo of [0, 1, 99, 100, 1_999, 8_500_000]) {
      expect(nairaToKobo(koboToNaira(kobo))).toBe(kobo);
    }
  });
});
