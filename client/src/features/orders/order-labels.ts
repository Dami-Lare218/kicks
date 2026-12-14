import type { OrderStatus, PaymentMethod, PaymentStatus } from '@kicks/shared';

/** How a status pill looks: a good outcome, something still in progress, or a dead end. */
export type StatusTone = 'done' | 'progress' | 'closed';

export interface StatusLabel {
  label: string;
  tone: StatusTone;
}

const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cod: 'Cash on delivery',
  flutterwave: 'Online (Flutterwave)',
};

const ORDER_STATUS_LABELS: Record<OrderStatus, StatusLabel> = {
  pending: { label: 'Pending', tone: 'progress' },
  paid: { label: 'Paid', tone: 'done' },
  processing: { label: 'Processing', tone: 'progress' },
  shipped: { label: 'Shipped', tone: 'progress' },
  delivered: { label: 'Delivered', tone: 'done' },
  cancelled: { label: 'Cancelled', tone: 'closed' },
};

const PAYMENT_STATUS_LABELS: Record<Exclude<PaymentStatus, 'pending'>, StatusLabel> = {
  paid: { label: 'Paid', tone: 'done' },
  failed: { label: 'Payment failed', tone: 'closed' },
  refund_pending: { label: 'Refund pending', tone: 'closed' },
  refunded: { label: 'Refunded', tone: 'closed' },
};

const orderDateFormatter = new Intl.DateTimeFormat('en-NG', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** The customer's orders page. */
export const ORDERS_PATH = '/account/orders';

/** The page of one of the customer's orders. */
export function orderPath(orderId: string): string {
  return `${ORDERS_PATH}/${encodeURIComponent(orderId)}`;
}

/** How the customer chose to pay, in plain words. */
export function paymentMethodLabel(method: PaymentMethod): string {
  return PAYMENT_METHOD_LABELS[method];
}

/** Where the order is in fulfilment. */
export function orderStatusLabel(status: OrderStatus): StatusLabel {
  return ORDER_STATUS_LABELS[status];
}

/** Where the payment is. An unpaid COD order is paid on delivery, not "awaiting" anything online. */
export function paymentStatusLabel(status: PaymentStatus, method: PaymentMethod): StatusLabel {
  if (status === 'pending') {
    return method === 'cod'
      ? { label: 'Pay on delivery', tone: 'progress' }
      : { label: 'Awaiting payment', tone: 'progress' };
  }
  return PAYMENT_STATUS_LABELS[status];
}

/** An ISO date as the customer reads it, e.g. `12 December 2026`. */
export function formatOrderDate(isoDate: string): string {
  return orderDateFormatter.format(new Date(isoDate));
}

/** `1 pair` / `3 pairs`. */
export function pairsLabel(count: number): string {
  return count === 1 ? '1 pair' : `${String(count)} pairs`;
}
