/** Client routes of the admin area (docs/admin.md, `/admin` route group). */
export const ADMIN_PATH = '/admin';
export const ADMIN_PRODUCTS_PATH = `${ADMIN_PATH}/products`;
export const ADMIN_NEW_PRODUCT_PATH = `${ADMIN_PRODUCTS_PATH}/new`;

/** The edit page of one product. */
export function getAdminEditProductPath(productId: string): string {
  return `${ADMIN_PRODUCTS_PATH}/${encodeURIComponent(productId)}/edit`;
}
