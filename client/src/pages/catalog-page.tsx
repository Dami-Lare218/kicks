import { productCategorySchema } from '@kicks/shared';
import { type JSX } from 'react';
import { Link, useSearchParams } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { getCategoryLabel } from '@/features/products/category-label';
import { cn } from '@/lib/utils';

/** Placeholder until the catalog feature is built. */
export function CatalogPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const parsedCategory = productCategorySchema.safeParse(searchParams.get('category'));
  const heading = parsedCategory.success
    ? `${getCategoryLabel(parsedCategory.data)} coming soon`
    : 'Catalog coming soon';

  return (
    <section className="mx-auto flex max-w-7xl flex-col items-start gap-6 px-5 py-16 md:px-8 lg:py-24">
      <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">{heading}</h1>
      <p className="max-w-md text-xl text-slate">
        We&apos;re adding shoes to the catalog. Check back soon.
      </p>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'focus-ring')}>
        Back to home
      </Link>
    </section>
  );
}
