import { type JSX } from 'react';
import { Link } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Shown when the product slug does not exist (the API answered 404). */
export function ProductNotFound(): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-6">
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">
        We couldn&apos;t find that shoe.
      </h1>
      <p className="max-w-md text-xl text-slate">
        The link may be old or mistyped. Every shoe we stock is in the catalogue.
      </p>
      <Link
        to="/products"
        className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'focus-ring')}
      >
        Back to all shoes
      </Link>
    </div>
  );
}
