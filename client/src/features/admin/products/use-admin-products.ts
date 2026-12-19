import { useCallback, useEffect, useState } from 'react';

import type { AdminProductRow, AdminProductStatus } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

import { fetchAdminProducts } from './admin-products-api';

export type AdminProductsStatus = 'loading' | 'success' | 'error';

interface AdminProductsState {
  status: AdminProductsStatus;
  products: AdminProductRow[];
  /** A message safe to show when loading failed. */
  errorMessage: string | null;
  /** Fetches the list again: after an error, or after a product changes. */
  reload: () => void;
}

interface SettledRequest {
  /** Which request this result belongs to. */
  key: string;
  status: Exclude<AdminProductsStatus, 'loading'>;
  products: AdminProductRow[];
  errorMessage: string | null;
}

/**
 * Loads the admin product table for one status filter. Changing the filter or
 * reloading cancels the request in flight, so a stale response never replaces
 * the current one.
 */
export function useAdminProducts(filter: AdminProductStatus): AdminProductsState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);
  const key = `${filter}:${String(attempt)}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const products = await fetchAdminProducts(filter, controller.signal);
        setSettled({ key, status: 'success', products, errorMessage: null });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        // 401/403 carry the server's own message; anything else is a connection problem.
        const errorMessage =
          error instanceof ApiError && (error.status === 401 || error.status === 403)
            ? error.message
            : null;
        setSettled({ key, status: 'error', products: [], errorMessage });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [filter, key]);

  const reload = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  const current = settled?.key === key ? settled : null;
  return {
    status: current?.status ?? 'loading',
    products: current?.products ?? [],
    errorMessage: current?.errorMessage ?? null,
    reload,
  };
}
