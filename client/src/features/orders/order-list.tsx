import { ChevronRight } from 'lucide-react';
import { type JSX } from 'react';
import { Link } from 'react-router';

import type { OrderSummary } from '@kicks/shared';

import { formatPrice } from '@/lib/format-price';
import { cn } from '@/lib/utils';

import {
  formatOrderDate,
  orderPath,
  orderStatusLabel,
  pairsLabel,
  paymentMethodLabel,
} from './order-labels';
import { OrderStatusBadge } from './order-status-badge';

/** One grid for the desktop column headings and every row, so the columns line up. */
const DESKTOP_COLUMNS =
  'lg:grid-cols-[minmax(0,1fr)_11rem_5rem_11rem_8rem_7rem_1rem] lg:gap-x-6 lg:px-3';

function OrderRow({ order }: { order: OrderSummary }): JSX.Element {
  return (
    <li className="border-b border-border">
      {/*
       * Phones and tablets: three lines (number and total; date and pairs;
       * payment and status). From `lg`, one row under the column headings.
       */}
      <Link
        to={orderPath(order.id)}
        className={cn(
          'group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 rounded py-5 focus-ring lg:py-4',
          DESKTOP_COLUMNS,
        )}
      >
        <span className="text-base font-semibold text-ink tabular-nums underline-offset-4 group-hover:underline lg:col-start-1 lg:row-start-1">
          Order #{order.number}
        </span>
        <span className="col-start-2 row-start-1 text-right text-base font-semibold text-ink tabular-nums lg:col-start-6">
          <span className="sr-only">Total </span>
          {formatPrice(order.total)}
        </span>
        <span className="col-span-2 text-sm text-slate tabular-nums lg:contents">
          <span className="lg:col-start-2 lg:row-start-1 lg:text-base lg:text-ink">
            <span className="sr-only">Placed </span>
            {formatOrderDate(order.placedAt)}
            <span className="lg:hidden">, </span>
          </span>
          <span className="lg:col-start-3 lg:row-start-1 lg:text-base">
            {pairsLabel(order.itemCount)}
          </span>
        </span>
        <span className="text-sm text-slate lg:col-start-4 lg:row-start-1 lg:text-base">
          <span className="sr-only">Payment: </span>
          {paymentMethodLabel(order.paymentMethod)}
        </span>
        <span className="col-start-2 justify-self-end lg:col-start-5 lg:row-start-1 lg:justify-self-start">
          <span className="sr-only">Status: </span>
          <OrderStatusBadge {...orderStatusLabel(order.status)} />
        </span>
        <ChevronRight
          aria-hidden="true"
          className="hidden size-4 text-slate lg:col-start-7 lg:row-start-1 lg:block"
        />
      </Link>
    </li>
  );
}

/** The customer's orders, newest first. Each row opens the order. */
export function OrderList({ orders }: { orders: OrderSummary[] }): JSX.Element {
  return (
    <div>
      <div
        aria-hidden="true"
        className={cn(
          'hidden border-b border-border pb-3 text-sm text-slate lg:grid',
          DESKTOP_COLUMNS,
        )}
      >
        <span>Order</span>
        <span>Placed</span>
        <span>Items</span>
        <span>Payment</span>
        <span>Status</span>
        <span className="text-right">Total</span>
        <span />
      </div>
      <ul aria-label="Orders" className="border-t border-border lg:border-t-0">
        {orders.map((order) => (
          <OrderRow key={order.id} order={order} />
        ))}
      </ul>
    </div>
  );
}
