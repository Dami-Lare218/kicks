import type { AdminProductRow } from '@kicks/shared';

import type { StatusLabel } from '@/features/orders/order-labels';
import { pairsLabel } from '@/features/orders/order-labels';

/** Active reads as still in play (Paper pill); Archived as closed (Shelf pill), like order statuses. */
export function productStatusLabel(archived: boolean): StatusLabel {
  return archived ? { label: 'Archived', tone: 'closed' } : { label: 'Active', tone: 'progress' };
}

interface StockSummary {
  /** Total available pairs, or a note when the product has no sizes. */
  total: string;
  /** Sold-out sizes, or null when every size has stock. */
  soldOut: string | null;
}

/** e.g. `{ total: '14 pairs', soldOut: '2 sizes sold out' }`. Counts exclude pairs on hold. */
export function stockSummary(product: AdminProductRow): StockSummary {
  if (product.sizeCount === 0) {
    return { total: 'No sizes', soldOut: null };
  }
  const total = pairsLabel(product.totalStock);
  if (product.soldOutSizes === 0) {
    return { total, soldOut: null };
  }
  if (product.soldOutSizes === product.sizeCount) {
    return { total, soldOut: 'All sizes sold out' };
  }
  const sizes = product.soldOutSizes === 1 ? '1 size' : `${String(product.soldOutSizes)} sizes`;
  return { total, soldOut: `${sizes} sold out` };
}
