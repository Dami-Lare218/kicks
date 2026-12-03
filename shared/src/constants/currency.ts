/**
 * Single source of truth for the store currency.
 * Prices are stored as integers in the minor unit (kobo for NGN), which also
 * matches Stripe's amount format. To change currency, edit this file only.
 */
export const STORE_CURRENCY = {
  code: 'NGN',
  locale: 'en-NG',
  minorUnit: 100,
} as const;
