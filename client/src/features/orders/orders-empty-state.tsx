import { type JSX } from 'react';
import { Link } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Shown to a customer who hasn't placed an order yet. */
export function OrdersEmptyState(): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-4 border-t border-border py-16">
      <h2 className="text-4xl text-ink">No orders yet</h2>
      <p className="max-w-md text-base text-slate">
        When you check out, your order shows up here so you can follow it to your door.
      </p>
      <Link
        to="/products"
        className={cn(buttonVariants({ size: 'lg' }), 'h-12 px-6 text-base focus-ring')}
      >
        Shop shoes
      </Link>
    </div>
  );
}
