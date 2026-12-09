import type {
  OrderResult,
  Order,
  PlaceOrderInput,
  PlaceOrderResult,
  VerifyPaymentInput,
} from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

function orderPath(orderId: string): string {
  return `/orders/${encodeURIComponent(orderId)}`;
}

/** Places the order from the server-side cart. A Flutterwave order also returns where to pay. */
export async function placeOrderRequest(input: PlaceOrderInput): Promise<PlaceOrderResult> {
  return apiRequest<PlaceOrderResult>('/orders', { method: 'POST', body: input });
}

/** One of the signed-in customer's orders. */
export async function fetchOrder(orderId: string, signal?: AbortSignal): Promise<Order> {
  const { order } = await apiRequest<OrderResult>(orderPath(orderId), signal ? { signal } : {});
  return order;
}

/**
 * Asks the server to verify a Flutterwave payment after the customer returns.
 * The redirect values are only hints; the server checks with Flutterwave itself.
 */
export async function verifyPaymentRequest(
  orderId: string,
  input: VerifyPaymentInput,
  signal?: AbortSignal,
): Promise<Order> {
  const { order } = await apiRequest<OrderResult>(`${orderPath(orderId)}/payment/verify`, {
    method: 'POST',
    body: input,
    ...(signal ? { signal } : {}),
  });
  return order;
}
