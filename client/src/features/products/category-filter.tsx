import { PRODUCT_CATEGORIES, type ProductCategory, type ProductListQuery } from '@kicks/shared';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { cn } from '@/lib/utils';

import { toProductsPath } from './catalog-query';
import { getCategoryLabel } from './category-label';

interface CategoryFilterProps {
  query: ProductListQuery;
}

interface FilterOption {
  label: string;
  category: ProductCategory | undefined;
}

const OPTIONS: FilterOption[] = [
  { label: 'All', category: undefined },
  ...PRODUCT_CATEGORIES.map((category) => ({ label: getCategoryLabel(category), category })),
];

/** Category links that keep the current sort. Scrolls sideways on narrow screens. */
export function CategoryFilter({ query }: CategoryFilterProps): JSX.Element {
  return (
    <nav aria-label="Filter by category" className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
      <ul className="flex gap-1">
        {OPTIONS.map((option) => {
          const isActive = option.category === query.category;
          const to = toProductsPath({
            ...(option.category ? { category: option.category } : {}),
            sort: query.sort,
          });

          return (
            <li key={option.label} className="shrink-0">
              <Link
                to={to}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'block rounded px-3 py-2 text-base font-medium text-ink underline-offset-8 focus-ring hover:underline',
                  isActive && 'underline decoration-2',
                )}
              >
                {option.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
