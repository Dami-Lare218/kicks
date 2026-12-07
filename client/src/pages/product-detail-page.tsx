import { type JSX } from 'react';
import { Link } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Placeholder until the product detail feature is built. Fetches nothing. */
export function ProductDetailPage(): JSX.Element {
  return (
    <section className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-5 py-16 md:px-8 lg:py-24">
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">Product details coming soon</h1>
      <p className="max-w-md text-xl text-slate">
        Photos, sizes and stock for each shoe are on the way.
      </p>
      <Link
        to="/products"
        className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'focus-ring')}
      >
        Back to all shoes
      </Link>
    </section>
  );
}
