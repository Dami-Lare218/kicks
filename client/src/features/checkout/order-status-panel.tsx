import { type JSX } from 'react';
import { Link } from 'react-router';

import type { Order } from '@kicks/shared';

import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type Tone = 'done' | 'waiting' | 'problem';

interface StatusCopy {
  tone: Tone;
  title: string;
  body: string;
  retryCheckout: boolean;
}

/** What the customer needs to know about an order's payment, in plain words. */
function describeStatus(order: Order): StatusCopy {
  const number = `#${order.number}`;
  switch (order.paymentStatus) {
    case 'paid':
      return {
        tone: 'done',
        title: 'Payment received',
        body: `Order ${number} is paid. We'll get your pairs ready for delivery.`,
        retryCheckout: false,
      };
    case 'refund_pending':
      if (order.paymentIssue === 'amount-mismatch' || order.paymentIssue === 'currency-mismatch') {
        return {
          tone: 'problem',
          title: 'This order was cancelled',
          body: `The payment we received for order ${number} didn't match its total, so the order was cancelled and no pairs were reserved for you. Kicks will review it and refund the amount to your original payment method.`,
          retryCheckout: true,
        };
      }
      return {
        tone: 'problem',
        title: 'This order was cancelled',
        body: 'We received your payment after this order was cancelled, so no pairs were reserved for you. Kicks will refund the full amount to your original payment method.',
        retryCheckout: true,
      };
    case 'refunded':
      return {
        tone: 'problem',
        title: 'Payment refunded',
        body: `Order ${number} was cancelled and your payment was refunded to your original payment method.`,
        retryCheckout: true,
      };
    case 'failed':
      return {
        tone: 'problem',
        title: 'Payment not completed',
        body: `The payment for order ${number} didn't go through, so the order was cancelled. Your cart is unchanged, so you can check out again.`,
        retryCheckout: true,
      };
    case 'pending':
      if (order.status === 'cancelled') {
        return {
          tone: 'problem',
          title: 'Order cancelled',
          body: `Order ${number} was cancelled. Your cart is unchanged.`,
          retryCheckout: true,
        };
      }
      if (order.paymentMethod === 'cod') {
        return {
          tone: 'done',
          title: 'Order placed',
          body: `We've got order ${number}. Pay in cash when it arrives.`,
          retryCheckout: false,
        };
      }
      return {
        tone: 'waiting',
        title: 'Payment processing',
        body: `We're waiting for Flutterwave to confirm the payment for order ${number}. Your pairs are held for you meanwhile.`,
        retryCheckout: false,
      };
  }
}

interface OrderStatusPanelProps {
  order: Order;
  isChecking: boolean;
  onCheckAgain: () => void;
}

/**
 * The confirmation's headline. A completed order sits on a Danfo surface, like
 * the label on the landing page's shoebox; any other outcome stays on Paper.
 */
export function OrderStatusPanel({
  order,
  isChecking,
  onCheckAgain,
}: OrderStatusPanelProps): JSX.Element {
  const copy = describeStatus(order);

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex flex-col items-start gap-4 rounded p-6 md:p-8',
        copy.tone === 'done' ? 'bg-danfo' : 'border border-border bg-paper',
      )}
    >
      <p className="text-sm font-medium text-ink tabular-nums">Order #{order.number}</p>
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">{copy.title}</h1>
      <p className="max-w-prose text-base text-ink">{copy.body}</p>

      {copy.tone === 'waiting' ? (
        <Button
          variant="outline"
          size="lg"
          disabled={isChecking}
          onClick={onCheckAgain}
          className="h-12 px-6 text-base focus-ring"
        >
          {isChecking ? 'Checking…' : 'Check payment again'}
        </Button>
      ) : null}

      {copy.retryCheckout ? (
        <Link
          to="/checkout"
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 px-6 text-base focus-ring')}
        >
          Check out again
        </Link>
      ) : (
        <Link
          to="/products"
          className="rounded text-base font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline"
        >
          Keep shopping
        </Link>
      )}
    </div>
  );
}
