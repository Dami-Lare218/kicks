import { ChevronLeft } from 'lucide-react';
import { useState, type JSX } from 'react';
import { Link, Navigate, useLocation, useParams } from 'react-router';

import type { Order } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/use-auth';
import { useCart } from '@/features/cart/use-cart';
import { verifyPaymentRequest } from '@/features/checkout/checkout-api';
import { OrderDetails } from '@/features/orders/order-details';
import { formatOrderDate, ORDERS_PATH } from '@/features/orders/order-labels';
import { useOrder } from '@/features/orders/use-order';
import { ApiError } from '@/lib/api-client';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

function BackToOrders(): JSX.Element {
  return (
    <Link
      to={ORDERS_PATH}
      className="inline-flex w-fit items-center gap-1 rounded text-base font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      My orders
    </Link>
  );
}

/**
 * Shown while an online payment is still unconfirmed. Checking asks the server
 * to verify with Flutterwave (rate-limited), so it only runs when pressed.
 */
function PendingPaymentNotice({
  order,
  onChecked,
}: {
  order: Order;
  onChecked: (order: Order) => void;
}): JSX.Element {
  const { refresh } = useCart();
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function checkPayment(): Promise<void> {
    setIsChecking(true);
    setError(null);
    try {
      onChecked(await verifyPaymentRequest(order.id, {}));
      // The payment outcome may have changed the cart (paid lines leave it, holds clear).
      void refresh();
    } catch (caught) {
      setError(
        caught instanceof ApiError ? caught.message : 'Something went wrong. Please try again.',
      );
    } finally {
      setIsChecking(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-4 rounded border border-border bg-paper p-6 md:p-8">
      <p className="max-w-prose text-base text-ink">
        We&apos;re waiting for Flutterwave to confirm the payment for this order. Your pairs are
        held for you meanwhile.
      </p>
      <Button
        variant="outline"
        size="lg"
        disabled={isChecking}
        onClick={() => {
          void checkPayment();
        }}
        className="h-12 px-6 text-base focus-ring"
      >
        {isChecking ? 'Checking…' : 'Check payment'}
      </Button>
      {error ? (
        <p role="alert" className="text-base text-ink">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** `/account/orders/:orderId`: one of the signed-in customer's orders. */
export function OrderDetailPage(): JSX.Element {
  const { status: authStatus } = useAuth();
  const location = useLocation();
  const { orderId = '' } = useParams();
  const { status, order, retry, replace } = useOrder(orderId, authStatus === 'authenticated');

  if (authStatus === 'anonymous') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  const awaitingOnlinePayment =
    order?.paymentMethod === 'flutterwave' &&
    order.paymentStatus === 'pending' &&
    order.status !== 'cancelled';

  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-10 px-5 py-16 md:px-8 lg:gap-12 lg:py-24">
      <BackToOrders />

      {status === 'loading' ? (
        <div role="status" className="flex flex-col gap-10">
          <span className="sr-only">Loading your order…</span>
          <div aria-hidden="true" className="flex flex-col gap-3">
            <div className={`h-12 w-64 lg:h-16 lg:w-96 ${PULSE}`} />
            <div className={`h-5 w-48 ${PULSE}`} />
          </div>
          <div
            aria-hidden="true"
            className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16"
          >
            <div className={`h-48 ${PULSE}`} />
            <div className={`h-72 ${PULSE}`} />
          </div>
        </div>
      ) : null}

      {status === 'not-found' ? (
        <div className="flex flex-col items-start gap-4">
          <h1 className="text-4xl text-ink">We can&apos;t find that order</h1>
          <p className="max-w-md text-base text-slate">
            Check the link, or open the order from your list of orders.
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-4">
          <h1 className="text-4xl text-ink">We couldn&apos;t load your order.</h1>
          <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
          <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
            Try again
          </Button>
        </div>
      ) : null}

      {status === 'success' && order ? (
        <>
          <header className="flex flex-col gap-3">
            <h1 className="text-5xl leading-[0.95] text-ink tabular-nums lg:text-7xl">
              Order #{order.number}
            </h1>
            <p className="text-base text-slate">Placed {formatOrderDate(order.placedAt)}</p>
          </header>
          {awaitingOnlinePayment ? (
            <PendingPaymentNotice order={order} onChecked={replace} />
          ) : null}
          <OrderDetails order={order} showStatuses />
        </>
      ) : null}
    </section>
  );
}
