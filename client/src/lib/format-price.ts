import { STORE_CURRENCY } from '@kicks/shared';

const priceFormatter = new Intl.NumberFormat(STORE_CURRENCY.locale, {
  style: 'currency',
  currency: STORE_CURRENCY.code,
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Formats a price stored in minor units (kobo) for display, e.g. `₦85,000`. */
export function formatPrice(amountInMinorUnits: number): string {
  return priceFormatter.format(amountInMinorUnits / STORE_CURRENCY.minorUnit);
}
