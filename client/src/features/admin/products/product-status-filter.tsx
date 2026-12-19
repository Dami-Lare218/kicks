import { type JSX } from 'react';
import { Link } from 'react-router';

import type { AdminProductStatus } from '@kicks/shared';

import { cn } from '@/lib/utils';

import { STATUS_FILTERS, toAdminProductsPath } from './admin-products-query';

interface ProductStatusFilterProps {
  value: AdminProductStatus;
}

/** Active / Archived / All, as links (the filter lives in the URL), styled like the catalogue's category filter. */
export function ProductStatusFilter({ value }: ProductStatusFilterProps): JSX.Element {
  return (
    <nav aria-label="Filter products by status">
      <ul className="flex gap-1">
        {STATUS_FILTERS.map((option) => {
          const isActive = option.status === value;
          return (
            <li key={option.status}>
              <Link
                to={toAdminProductsPath(option.status)}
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
