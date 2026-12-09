import { STORE_CURRENCY } from '@kicks/shared';

/**
 * The single place where Kicks converts between its stored amounts (whole kobo,
 * docs/database.md) and the amounts Flutterwave's API sends and receives.
 *
 * ASSUMPTION, NOT YET VERIFIED: Flutterwave's v3 API takes and returns NGN
 * amounts in NAIRA (the major unit), not kobo.
 * - The official Checkout docs never say so outright. Their example sends
 *   `amount: '7500'` with `currency: 'NGN'`, and the API reference types `amount`
 *   as an integer.
 * - The verify-transaction sample in Flutterwave's Node SDK docs returns
 *   `amount: 100` with `app_fee: 1.4` (about 1.4%), which reads as naira.
 * - A ₦100 Test Mode payment should confirm it. At the time of writing, the
 *   sandbox checkout returned a Cloudflare 504 and no transaction was recorded.
 *
 * If the sandbox shows the amounts are in kobo, change KOBO_PER_FLUTTERWAVE_UNIT
 * below to 1. Nothing else needs to change.
 */
const KOBO_PER_FLUTTERWAVE_UNIT = STORE_CURRENCY.minorUnit;

/**
 * Converts a Kicks amount in kobo to the `amount` sent to Flutterwave (naira).
 * The API reference types `amount` as an integer, so an amount that is not a
 * whole number of naira is refused instead of being rounded: Kicks never
 * charges a different amount from the order total.
 */
export function koboToFlutterwaveAmount(kobo: number): number {
  if (!Number.isInteger(kobo) || kobo < 0) {
    throw new Error('Order total must be a whole, non-negative number of kobo.');
  }
  if (kobo % KOBO_PER_FLUTTERWAVE_UNIT !== 0) {
    throw new Error('Order total must be a whole number of naira for Flutterwave.');
  }
  return kobo / KOBO_PER_FLUTTERWAVE_UNIT;
}

/**
 * Converts an `amount` reported by Flutterwave (naira, possibly with a fraction)
 * back to whole kobo, for comparing a verified payment with the order total.
 */
export function flutterwaveAmountToKobo(amount: number): number {
  return Math.round(amount * KOBO_PER_FLUTTERWAVE_UNIT);
}
