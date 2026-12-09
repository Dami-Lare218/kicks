import { useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router';

import type { Order, VerifyPaymentInput } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/use-auth';
import { useCart } from '@/features/cart/use-cart';
import { fetchOrder, verifyPaymentRequest } from '@/features/checkout/checkout-api';
import { CheckoutSummary } from '@/features/checkout/checkout-summary';
import { OrderStatusPanel } from '@/features/checkout/order-status-panel';
import { ApiError } from '@/lib/api-client';

type LoadStatus = 'loading' | 'ready' | 'not-found' | 'error';

interface Settled {
  key: string;
  status: Exclude<LoadStatus, 'loading'>;
  order: Order | null;
}

const PAYMENT_METHOD_LABELS: Record<Order['paymentMethod'], string> = {
  flutterwave: 'Paid online with Flutterwave',
  cod: 'Cash on delivery',
};

/**
 * The values Flutterwave adds to the redirect (`status`, `transaction_id`).
 * They are only hints: the server verifies the payment with Flutterwave.
 */
function readRedirectHints(params: URLSearchParams): VerifyPaymentInput | null {
  const transactionId = params.get('transaction_id');
  const status = params.get('status');
  if (!transactionId && !status) {
    return null;
  }
  return {
    ...(transactionId && /^\d{1,20}$/.test(transactionId) ? { transactionId } : {}),
    ...(status ? { redirectStatus: status.slice(0, 32) } : {}),
  };
}

/**
 * Loads the order. A Flutterwave order that is not settled yet is verified on
 * the server, with the redirect hints the first time.
 */
async function loadOrder(
  orderId: string,
  hints: VerifyPaymentInput | null,
  signal: AbortSignal,
): Promise<Order> {
  if (hints) {
    return verifyPaymentRequest(orderId, hints, signal);
  }
  const order = await fetchOrder(orderId, signal);
  if (order.paymentMethod === 'flutterwave' && order.paymentStatus === 'pending') {
    return verifyPaymentRequest(orderId, {}, signal);
  }
  return order;
}

function OrderDetails({ order }: { order: Order }): JSX.Element {
  const address = order.shippingAddress;
  const paymentLabel =
    order.paymentMethod === 'flutterwave' && order.paymentStatus !== 'paid'
      ? 'Online with Flutterwave'
      : PAYMENT_METHOD_LABELS[order.paymentMethod];

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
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

/** `/checkout/confirmation/:orderId`: the outcome of a checkout, after COD or Flutterwave. */
export function OrderConfirmationPage(): JSX.Element {
  const { status: authStatus } = useAuth();
  const { refresh } = useCart();
  const location = useLocation();
  const { orderId = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  /** The redirect hints are sent once, then dropped from the URL. */
  const hintsRef = useRef<VerifyPaymentInput | null>(readRedirectHints(searchParams));

  const isSignedIn = authStatus === 'authenticated';
  const requestKey = `${orderId}|${String(attempt)}`;

  useEffect(() => {
    if (!isSignedIn) {
      return;
    }
    const controller = new AbortController();
    const hints = hintsRef.current;

    async function load(): Promise<void> {
      try {
        const order = await loadOrder(orderId, hints, controller.signal);
        hintsRef.current = null;
        setSettled({ key: requestKey, status: 'ready', order });
        // The payment outcome may have changed the cart (paid lines leave it, holds clear).
        void refresh();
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
  }, [isSignedIn, orderId, requestKey, refresh]);

  const hasHints = searchParams.has('status') || searchParams.has('transaction_id');
  const isReady = settled?.key === requestKey && settled.status === 'ready';

  // Once verified, tidy Flutterwave's values out of the URL.
  useEffect(() => {
    if (isReady && hasHints) {
      setSearchParams(new URLSearchParams(), { replace: true });
    }
  }, [isReady, hasHints, setSearchParams]);

  const checkAgain = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  if (authStatus === 'anonymous') {
    return (
      <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />
    );
  }

  const current = settled?.key === requestKey ? settled : null;
  // Keep showing the last order while "Check payment again" runs.
  const order = current?.order ?? (settled?.status === 'ready' ? settled.order : null);
  const isChecking = current === null;

  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-12 px-5 py-16 md:px-8 lg:py-24">
      {isChecking && !order ? (
        <div role="status" className="flex flex-col gap-4">
          <p className="text-xl font-semibold text-ink">Checking your order…</p>
          <div
            aria-hidden="true"
            className="h-48 animate-pulse rounded bg-shelf motion-reduce:animate-none"
          />
        </div>
      ) : null}

      {current?.status === 'not-found' ? (
        <div className="flex flex-col items-start gap-4">
          <h1 className="text-4xl text-ink">We can&apos;t find that order</h1>
          <p className="max-w-md text-base text-slate">
            Check the link, or start again from your cart.
          </p>
          <Link
            to="/products"
            className="inline-flex h-12 items-center rounded bg-ink px-6 text-base font-medium text-paper focus-ring hover:bg-ink/85"
          >
            Shop shoes
          </Link>
        </div>
      ) : null}

      {current?.status === 'error' && !order ? (
        <div role="alert" className="flex flex-col items-start gap-4">
          <h1 className="text-4xl text-ink">We couldn&apos;t load your order.</h1>
          <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
          <Button variant="outline" size="lg" onClick={checkAgain} className="focus-ring">
            Try again
          </Button>
        </div>
      ) : null}

      {order ? (
        <>
          <OrderStatusPanel order={order} isChecking={isChecking} onCheckAgain={checkAgain} />
          <OrderDetails order={order} />
        </>
      ) : null}
    </section>
  );
}
