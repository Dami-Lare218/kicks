import { type JSX } from 'react';
import { Link } from 'react-router';

import type { AdminProductStatus } from '@kicks/shared';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

import { ADMIN_NEW_PRODUCT_PATH } from '../admin-paths';

const COPY: Record<AdminProductStatus, { title: string; body: string }> = {
  active: {
    title: 'No products in the store',
    body: 'Products you add show up here and in the store.',
  },
  archived: {
    title: 'Nothing archived',
    body: 'Archived products are hidden from the store. They show up here so you can restore them.',
  },
  all: {
    title: 'No products yet',
    body: 'Add your first product with its sizes, stock and photos.',
  },
};

/** Shown when the current filter has no products. Archived has no "Add product": there's nothing to add there. */
export function ProductsEmptyState({ filter }: { filter: AdminProductStatus }): JSX.Element {
  const { title, body } = COPY[filter];
  return (
    <div className="flex flex-col items-start gap-4 border-t border-border py-16">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      <p className="max-w-md text-base text-slate">{body}</p>
      {filter === 'archived' ? null : (
        <Link
          to={ADMIN_NEW_PRODUCT_PATH}
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 px-6 text-base focus-ring')}
        >
          Add product
        </Link>
      )}
    </div>
  );
}
