import type { OrderListResult, OrderSummary } from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

/** The signed-in customer's placed orders, newest first (at most `MAX_ORDER_LIST`). */
export async function fetchOrders(signal?: AbortSignal): Promise<OrderSummary[]> {
  const { orders } = await apiRequest<OrderListResult>('/orders', signal ? { signal } : {});
  return orders;
}
