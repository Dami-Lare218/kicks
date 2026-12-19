import { adminProductStatusSchema, type AdminProductStatus } from '@kicks/shared';

import { ADMIN_PRODUCTS_PATH } from '../admin-paths';

/** The filter's options, in order. Active is the default. */
export const STATUS_FILTERS: readonly { status: AdminProductStatus; label: string }[] = [
  { status: 'active', label: 'Active' },
  { status: 'archived', label: 'Archived' },
  { status: 'all', label: 'All' },
];

/**
 * The status filter from the URL (`?status=archived`), read with the shared
 * schema. A missing or unknown value falls back to `active`.
 */
export function parseAdminProductStatus(searchParams: URLSearchParams): AdminProductStatus {
  const parsed = adminProductStatusSchema.safeParse(searchParams.get('status') ?? undefined);
  return parsed.success ? parsed.data : 'active';
}

/** The product list URL for a filter, leaving out the default, e.g. `/admin/products?status=all`. */
export function toAdminProductsPath(status: AdminProductStatus): string {
  return status === 'active' ? ADMIN_PRODUCTS_PATH : `${ADMIN_PRODUCTS_PATH}?status=${status}`;
}
