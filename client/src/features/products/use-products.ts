import { useCallback, useEffect, useState } from 'react';

import type { ProductListQuery, ProductSummary } from '@kicks/shared';

import { fetchProducts } from './products-api';

export type ProductsStatus = 'loading' | 'success' | 'error';

interface ProductsState {
  status: ProductsStatus;
  products: ProductSummary[];
  /** Fetches the same query again, for example after an error. */
  retry: () => void;
}

interface SettledRequest {
  /** Which request this result belongs to. */
  key: string;
  status: 'success' | 'error';
  products: ProductSummary[];
}

/**
 * Loads the catalogue for a query. A newer query (or a retry) cancels the request
 * in flight, so a slow, stale response can never replace the current one.
 * While the latest request is pending the status is `loading`.
 */
export function useProducts(query: ProductListQuery): ProductsState {
  const { category, sort } = query;
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);
  const requestKey = `${category ?? 'all'}|${sort}|${attempt}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const products = await fetchProducts(
          { ...(category ? { category } : {}), sort },
          controller.signal,
        );
        setSettled({ key: requestKey, status: 'success', products });
      } catch {
        if (!controller.signal.aborted) {
          setSettled({ key: requestKey, status: 'error', products: [] });
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [category, sort, requestKey]);

  const retry = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  if (settled?.key !== requestKey) {
    return { status: 'loading', products: [], retry };
  }
  return { status: settled.status, products: settled.products, retry };
}
