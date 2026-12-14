import { type JSX } from 'react';

import type { Order } from '@kicks/shared';

import { CheckoutSummary } from '@/features/checkout/checkout-summary';

import { orderStatusLabel, paymentStatusLabel } from './order-labels';
import { OrderStatusBadge } from './order-status-badge';

const PAYMENT_METHOD_LABELS: Record<Order['paymentMethod'], string> = {
  flutterwave: 'Paid online with Flutterwave',
  cod: 'Cash on delivery',
};

interface OrderDetailsProps {
  order: Order;
  /** Adds the order and payment status pills (the order page; the confirmation has its own panel). */
  showStatuses?: boolean;
}

/** The order and payment status pills, side by side. */
function OrderStatuses({ order }: { order: Order }): JSX.Element {
  return (
    <dl className="flex flex-wrap gap-x-12 gap-y-8">
      <div className="flex flex-col gap-2">
        <dt className="text-xl font-semibold text-ink">Order status</dt>
        <dd>
          <OrderStatusBadge {...orderStatusLabel(order.status)} />
        </dd>
      </div>
      <div className="flex flex-col gap-2">
        <dt className="text-xl font-semibold text-ink">Payment status</dt>
        <dd>
          <OrderStatusBadge {...paymentStatusLabel(order.paymentStatus, order.paymentMethod)} />
        </dd>
      </div>
    </dl>
  );
}

/** An order's delivery address, payment and lines with totals. */
export function OrderDetails({ order, showStatuses = false }: OrderDetailsProps): JSX.Element {
  const address = order.shippingAddress;
  const paymentLabel =
    order.paymentMethod === 'flutterwave' && order.paymentStatus !== 'paid'
      ? 'Online with Flutterwave'
      : PAYMENT_METHOD_LABELS[order.paymentMethod];

  const details = (
    <dl className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <dt className="text-xl font-semibold text-ink">Delivery address</dt>
        <dd className="flex flex-col text-base text-slate">
          <span className="text-ink">{address.fullName}</span>
          <span>{address.addressLine1}</span>
          {address.addressLine2 ? <span>{address.addressLine2}</span> : null}
          <span>
            {address.city}, {address.state}
          </span>
          <span className="tabular-nums">{address.phone}</span>
        </dd>
      </div>
      <div className="flex flex-col gap-2">
        <dt className="text-xl font-semibold text-ink">Payment</dt>
        <dd className="text-base text-slate">{paymentLabel}</dd>
      </div>
    </dl>
  );

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
      {showStatuses ? (
        <div className="flex flex-col gap-8">
          <OrderStatuses order={order} />
          {details}
        </div>
      ) : (
        details
      )}
      <CheckoutSummary
        title="Your order"
        lines={order.items.map((item) => ({
          key: `${item.productId}:${String(item.size)}`,
          name: item.name,
          imageUrl: item.imageUrl,
          size: item.size,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
        }))}
        subtotal={order.subtotal}
        deliveryFee={order.deliveryFee}
        total={order.total}
      />
    </div>
  );
}
