import { useCallback, useEffect, useState } from 'react';

import type { AdminProduct } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

import { fetchAdminProduct } from './admin-products-api';

export type AdminProductLoadStatus = 'loading' | 'success' | 'not-found' | 'error';

interface AdminProductState {
  status: AdminProductLoadStatus;
  product: AdminProduct | null;
  /** Changes on every load, so a form can start again from the reloaded product. */
  loadKey: string;
  /** Loads the product again: after an error, or to get the latest after a save conflict. */
  reload: () => void;
  /** Shows a copy the server just returned (after archive or restore) without loading again. */
  replace: (product: AdminProduct) => void;
}

interface SettledRequest {
  key: string;
  status: Exclude<AdminProductLoadStatus, 'loading'>;
  product: AdminProduct | null;
}

/** Loads one product for the edit form. A malformed or unknown ID shows as `not-found`. */
export function useAdminProduct(productId: string): AdminProductState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);
  const loadKey = `${productId}|${String(attempt)}`;

  useEffect(() => {
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const product = await fetchAdminProduct(productId, controller.signal);
        setSettled({ key: loadKey, status: 'success', product });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const status = error instanceof ApiError && error.status === 404 ? 'not-found' : 'error';
        setSettled({ key: loadKey, status, product: null });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [productId, loadKey]);

  const reload = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  const replace = useCallback(
    (product: AdminProduct): void => {
      setSettled({ key: loadKey, status: 'success', product });
    },
    [loadKey],
  );

  const current = settled?.key === loadKey ? settled : null;
  return {
    status: current?.status ?? 'loading',
    product: current?.product ?? null,
    loadKey,
    reload,
    replace,
  };
}
