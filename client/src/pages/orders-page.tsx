import { type JSX } from 'react';
import { Navigate, useLocation } from 'react-router';

import { MAX_ORDER_LIST } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/use-auth';
import { OrderList } from '@/features/orders/order-list';
import { OrderListSkeleton } from '@/features/orders/order-list-skeleton';
import { OrdersEmptyState } from '@/features/orders/orders-empty-state';
import { useOrders } from '@/features/orders/use-orders';

/** `/account/orders`: the signed-in customer's orders, newest first. */
export function OrdersPage(): JSX.Element {
  const { status: authStatus } = useAuth();
  const location = useLocation();
  const { status, orders, retry } = useOrders(authStatus === 'authenticated');

  if (authStatus === 'anonymous') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  return (
    <section className="mx-auto flex max-w-7xl flex-col gap-10 px-5 py-16 md:px-8 lg:gap-12 lg:py-24">
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">My orders</h1>

      {status === 'loading' ? (
        <div role="status">
          <span className="sr-only">Loading your orders…</span>
          <OrderListSkeleton />
        </div>
      ) : null}

      {status === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-4 border-t border-border py-16">
          <h2 className="text-4xl text-ink">We couldn&apos;t load your orders.</h2>
          <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
          <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
            Try again
          </Button>
        </div>
      ) : null}

      {status === 'success' && orders.length === 0 ? <OrdersEmptyState /> : null}

      {status === 'success' && orders.length > 0 ? (
        <div className="flex flex-col gap-4">
          <OrderList orders={orders} />
          {orders.length >= MAX_ORDER_LIST ? (
            <p className="text-sm text-slate">Showing your {MAX_ORDER_LIST} most recent orders.</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
