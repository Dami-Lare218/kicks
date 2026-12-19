/**
 * Which products customers can see and buy. Archived products are hidden from
 * the storefront and can't be added, kept in a cart or reserved, but the
 * document stays for order history and restoring (plans/feat/admin-products.md).
 * Documents written before `archived` existed have no value, so they count as
 * active: always filter with `$ne: true`, never `archived: false`.
 *
 * Every customer-facing `Product` query spreads this filter. Stock-service's
 * release, commit, extend and sweeper queries deliberately do not, so holds on
 * a product archived mid-checkout still finish normally.
 */
export const ACTIVE_PRODUCT_FILTER = { archived: { $ne: true } } as const;
