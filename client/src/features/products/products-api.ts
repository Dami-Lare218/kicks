import type {
  ProductDetail,
  ProductDetailResult,
  ProductListQuery,
  ProductListResult,
  ProductSummary,
} from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

import { toCatalogSearch } from './catalog-query';

export async function fetchProducts(
  query: ProductListQuery,
  signal: AbortSignal,
): Promise<ProductSummary[]> {
  const data = await apiRequest<ProductListResult>(`/products${toCatalogSearch(query)}`, {
    signal,
  });
  return data.products;
}

/** One product for the detail page. Rejects with an `ApiError` (404 when the slug is unknown). */
export async function fetchProduct(slug: string, signal: AbortSignal): Promise<ProductDetail> {
  const data = await apiRequest<ProductDetailResult>(`/products/${encodeURIComponent(slug)}`, {
    signal,
  });
  return data.product;
}
