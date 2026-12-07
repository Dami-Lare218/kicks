import type { ProductListQuery, ProductSummary, ProductListResult } from '@kicks/shared';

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
