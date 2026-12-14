import { useCallback, useEffect, useState } from 'react';

import type { OrderSummary } from '@kicks/shared';

import { fetchOrders } from './orders-api';

export type OrdersStatus = 'loading' | 'success' | 'error';

interface OrdersState {
  status: OrdersStatus;
  orders: OrderSummary[];
  /** Fetches the list again, for example after an error. */
  retry: () => void;
}

interface SettledRequest {
  /** Which request this result belongs to. */
  key: number;
  status: Exclude<OrdersStatus, 'loading'>;
  orders: OrderSummary[];
}

/**
 * Loads the signed-in customer's orders once `enabled` (the session is known
 * to be signed in). A retry cancels the request in flight, so a stale response
 * never replaces the current one.
 */
export function useOrders(enabled: boolean): OrdersState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const orders = await fetchOrders(controller.signal);
        setSettled({ key: attempt, status: 'success', orders });
      } catch {
        if (controller.signal.aborted) {
          return;
        }
        setSettled({ key: attempt, status: 'error', orders: [] });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [enabled, attempt]);

  const retry = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  const current = settled?.key === attempt ? settled : null;
  return {
    status: current?.status ?? 'loading',
    orders: current?.orders ?? [],
    retry,
  };
}
