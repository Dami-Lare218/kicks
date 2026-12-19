import { type JSX, type ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/use-auth';
import { StorefrontLayout } from '@/features/layout/storefront-layout';
import { ORDERS_PATH } from '@/features/orders/order-labels';
import { cn } from '@/lib/utils';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** The admin header and a few rows, in Shelf, while the stored session is checked. */
function AdminShellSkeleton(): JSX.Element {
  return (
    <div role="status" className="min-h-svh bg-paper">
      <span className="sr-only">Loading the admin area…</span>
      <div aria-hidden="true">
        <div className="border-b border-border">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
            <div className={`h-7 w-32 ${PULSE}`} />
            <div className={`h-7 w-24 ${PULSE}`} />
          </div>
        </div>
        <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-10 md:px-8 lg:py-12">
          <div className={`h-9 w-48 ${PULSE}`} />
          <div className="border-t border-border">
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="flex items-center gap-4 border-b border-border py-4">
                <div className={`size-12 shrink-0 ${PULSE}`} />
                <div className={`h-5 w-48 ${PULSE}`} />
                <div className={`ml-auto h-7 w-20 ${PULSE}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** A signed-in customer who opens an admin page. Shown in the storefront frame. */
function AdminNoAccess(): JSX.Element {
  return (
    <section className="mx-auto flex max-w-7xl flex-col items-start gap-4 px-5 py-16 md:px-8 lg:py-24">
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">You don&apos;t have access</h1>
      <p className="max-w-md text-base text-slate">
        This area is for the people who run Kicks. Your account can still shop and follow its
        orders.
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          to="/products"
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 px-6 text-base focus-ring')}
        >
          Shop shoes
        </Link>
        <Link
          to={ORDERS_PATH}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'lg' }),
            'h-12 px-6 text-base focus-ring',
          )}
        >
          My orders
        </Link>
      </div>
    </section>
  );
}

interface RequireAdminProps {
  children: ReactNode;
}

/**
 * Shows the admin area to admins only. This is for display: the server checks
 * the admin role on every `/api/admin` request (docs/admin.md), so hiding pages
 * here protects nothing on its own.
 *
 * - while the stored session is checked: a skeleton of the admin page;
 * - signed out: to `/login`, which returns here after signing in;
 * - signed in without the admin role: "You don't have access".
 */
export function RequireAdmin({ children }: RequireAdminProps): JSX.Element {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AdminShellSkeleton />;
  }
  if (!user) {
    return (
      <Navigate to="/login" state={{ from: `${location.pathname}${location.search}` }} replace />
    );
  }
  if (user.role !== 'admin') {
    return (
      <StorefrontLayout>
        <AdminNoAccess />
      </StorefrontLayout>
    );
  }
  return <>{children}</>;
}
