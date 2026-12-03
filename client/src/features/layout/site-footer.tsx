import { PRODUCT_CATEGORIES } from '@kicks/shared';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { getCategoryLabel } from '@/features/products/category-label';

export function SiteFooter(): JSX.Element {
  const year = new Date().getFullYear();

  return (
    <footer className="border-t border-paper/10 bg-ink text-paper">
      <div className="mx-auto flex max-w-7xl flex-col gap-8 px-5 py-12 md:flex-row md:items-start md:justify-between md:px-8">
        <p className="font-display text-4xl leading-none font-extrabold [font-stretch:75%]">
          Kicks
        </p>
        <nav aria-label="Categories">
          <ul className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
            {PRODUCT_CATEGORIES.map((category) => (
              <li key={category}>
                <Link
                  to={`/products?category=${category}`}
                  className="rounded underline-offset-4 focus-ring hover:underline"
                >
                  {getCategoryLabel(category)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="mx-auto max-w-7xl px-5 pb-8 md:px-8">
        <p className="border-t border-paper/20 pt-6 text-xs text-paper/70">
          © {year} Kicks. Prices in Nigerian naira (₦).
        </p>
      </div>
    </footer>
  );
}
