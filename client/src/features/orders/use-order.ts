import { useCallback, useEffect, useState } from 'react';

import type { Order } from '@kicks/shared';

import { fetchOrder } from '@/features/checkout/checkout-api';
import { ApiError } from '@/lib/api-client';

export type OrderStatusState = 'loading' | 'success' | 'not-found' | 'error';

interface OrderState {
  status: OrderStatusState;
  order: Order | null;
  /** Fetches the order again, for example after an error. */
  retry: () => void;
  /** Replaces the shown order, for example with the result of a payment check. */
  replace: (order: Order) => void;
}

interface SettledRequest {
  key: string;
  status: Exclude<OrderStatusState, 'loading'>;
  order: Order | null;
}

/**
 * Loads one of the signed-in customer's orders. The server answers `404` for a
 * malformed ID or someone else's order, which shows as `not-found`.
 */
export function useOrder(orderId: string, enabled: boolean): OrderState {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledRequest | null>(null);
  const requestKey = `${orderId}|${String(attempt)}`;

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = new AbortController();

    async function load(): Promise<void> {
      try {
        const order = await fetchOrder(orderId, controller.signal);
        setSettled({ key: requestKey, status: 'success', order });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const status = error instanceof ApiError && error.status === 404 ? 'not-found' : 'error';
        setSettled({ key: requestKey, status, order: null });
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [enabled, orderId, requestKey]);

  const retry = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  const replace = useCallback(
    (order: Order): void => {
      setSettled({ key: requestKey, status: 'success', order });
    },
    [requestKey],
  );

  const current = settled?.key === requestKey ? settled : null;
  return {
    status: current?.status ?? 'loading',
    order: current?.order ?? null,
    retry,
    replace,
  };
}
