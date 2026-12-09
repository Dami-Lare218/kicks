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
