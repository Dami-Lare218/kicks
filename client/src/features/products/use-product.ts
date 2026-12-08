import { useCallback, useEffect, useState } from 'react';

import type { ProductDetail } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

import { fetchProduct } from './products-api';

export type ProductStatus = 'loading' | 'success' | 'not-found' | 'error';

interface ProductState {
  status: ProductStatus;
  product: ProductDetail | null;
  /** Fetches the same product again, for example after an error. */
  retry: () => void;
}

interface SettledRequest {
  /** Which request this result belongs to. */
  key: string;
  status: Exclude<ProductStatus, 'loading'>;
  product: ProductDetail | null;
}

/**
 * Loads one product by slug. A newer slug (or a retry) cancels the request in
 * flight, so a stale response never replaces the current one. A `404` from the
 * API means the product does not exist.
 */
export function useProduct(slug: string): ProductState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);
  const requestKey = `${slug}|${attempt}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const product = await fetchProduct(slug, controller.signal);
        setSettled({ key: requestKey, status: 'success', product });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const status = error instanceof ApiError && error.status === 404 ? 'not-found' : 'error';
        setSettled({ key: requestKey, status, product: null });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [slug, requestKey]);

  const retry = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  if (settled?.key !== requestKey) {
    return { status: 'loading', product: null, retry };
  }
  return { status: settled.status, product: settled.product, retry };
}
