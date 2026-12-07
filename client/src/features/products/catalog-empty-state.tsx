import { type ProductCategory } from '@kicks/shared';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { getCategoryLabel } from './category-label';

interface CatalogEmptyStateProps {
  /** The active category filter, if any. */
  category: ProductCategory | undefined;
}

/** Shown when no products match: offers the full catalogue when a filter is active. */
export function CatalogEmptyState({ category }: CatalogEmptyStateProps): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-4 border-t border-border py-16">
      <h2 className="text-4xl text-ink">
        {category ? `No ${getCategoryLabel(category)} shoes yet` : 'No shoes yet'}
      </h2>
      <p className="max-w-md text-base text-slate">
        {category
          ? 'New pairs arrive often. Try another category or browse every shoe in the store.'
          : 'We’re adding shoes to the catalogue. Check back soon.'}
      </p>
      {category ? (
        <Link
          to="/products"
          className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'focus-ring')}
        >
          View all shoes
        </Link>
      ) : null}
    </div>
  );
}
