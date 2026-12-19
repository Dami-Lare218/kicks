/**
 * Single source of truth for the store currency.
 * Prices are stored as integers in the minor unit (kobo for NGN). The server
 * converts to the payment provider's unit in one place (flutterwave-amount.ts).
 * To change currency, edit this file only.
 */
export const STORE_CURRENCY = {
  code: 'NGN',
  locale: 'en-NG',
  minorUnit: 100,
} as const;

/**
 * Converts an amount in naira (as typed in a form, possibly with kobo after the
 * point) to whole kobo. Rounds to the nearest kobo, so floating-point noise such
 * as `0.1 + 0.2` never produces a fractional amount. It does not validate: a
 * negative amount stays negative and `NaN` stays `NaN`, for the shared product
 * schemas to reject.
 */
export function nairaToKobo(naira: number): number {
  if (!Number.isFinite(naira)) {
    return naira;
  }
  return Math.round(naira * STORE_CURRENCY.minorUnit);
}

/** Converts whole kobo to naira, for showing a stored price in a form. */
export function koboToNaira(kobo: number): number {
  return kobo / STORE_CURRENCY.minorUnit;
}
