import type {
  AdminProduct,
  AdminProductCreateInput,
  AdminProductListResult,
  AdminProductResult,
  AdminProductRow,
  AdminProductStatus,
  AdminProductUpdateInput,
  ProductImageUploadResult,
} from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

/*
 * Admin product calls. Admin only: the server answers 401 without a token and
 * 403 for a customer, whatever the client shows.
 */

/** Rows of the admin product table, most recently updated first. */
export async function fetchAdminProducts(
  status: AdminProductStatus,
  signal?: AbortSignal,
): Promise<AdminProductRow[]> {
  const search = new URLSearchParams({ status });
  const { products } = await apiRequest<AdminProductListResult>(
    `/admin/products?${search.toString()}`,
    signal ? { signal } : {},
  );
  return products;
}

/** One product for the edit form, archived or not (404 when there is none). */
export async function fetchAdminProduct(
  productId: string,
  signal?: AbortSignal,
): Promise<AdminProduct> {
  const { product } = await apiRequest<AdminProductResult>(
    `/admin/products/${encodeURIComponent(productId)}`,
    signal ? { signal } : {},
  );
  return product;
}

/** Creates a product (409 with `fieldErrors.slug` when the slug is taken). */
export async function createAdminProduct(input: AdminProductCreateInput): Promise<AdminProduct> {
  const { product } = await apiRequest<AdminProductResult>('/admin/products', {
    method: 'POST',
    body: input,
  });
  return product;
}

/** Saves an edit. 409 when the product or its stock changed since it was loaded. */
export async function updateAdminProduct(
  productId: string,
  input: AdminProductUpdateInput,
): Promise<AdminProduct> {
  const { product } = await apiRequest<AdminProductResult>(
    `/admin/products/${encodeURIComponent(productId)}`,
    { method: 'PUT', body: input },
  );
  return product;
}

/**
 * Uploads one photo (multipart field `image`) and returns its delivery URL.
 * 503 when photo upload isn't configured on the server.
 */
export async function uploadProductImage(file: File, signal?: AbortSignal): Promise<string> {
  const body = new FormData();
  body.append('image', file);
  const { url } = await apiRequest<ProductImageUploadResult>('/admin/product-images', {
    method: 'POST',
    body,
    ...(signal ? { signal } : {}),
  });
  return url;
}

/** Hides a product from the store. Repeating it is harmless. Orders are never touched. */
export async function archiveAdminProduct(productId: string): Promise<AdminProduct> {
  const { product } = await apiRequest<AdminProductResult>(
    `/admin/products/${encodeURIComponent(productId)}/archive`,
    { method: 'POST' },
  );
  return product;
}

/** Puts an archived product back on sale with its stock and photos. Repeating it is harmless. */
export async function restoreAdminProduct(productId: string): Promise<AdminProduct> {
  const { product } = await apiRequest<AdminProductResult>(
    `/admin/products/${encodeURIComponent(productId)}/restore`,
    { method: 'POST' },
  );
  return product;
}
