import { type ProductSort } from '@kicks/shared';
import { type JSX } from 'react';
import { useSearchParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { CatalogEmptyState } from '@/features/products/catalog-empty-state';
import { parseCatalogQuery, toCatalogSearch } from '@/features/products/catalog-query';
import { CategoryFilter } from '@/features/products/category-filter';
import { getCategoryLabel } from '@/features/products/category-label';
import { ProductGrid } from '@/features/products/product-grid';
import { ProductGridSkeleton } from '@/features/products/product-grid-skeleton';
import { SortSelect } from '@/features/products/sort-select';
import { useProducts } from '@/features/products/use-products';

/** The public catalogue. The category and sort live in the URL. */
export function CatalogPage(): JSX.Element {
  const [searchParams, setSearchParams] = useSearchParams();
  const query = parseCatalogQuery(searchParams);
  const { status, products, retry } = useProducts(query);

  const heading = query.category ? getCategoryLabel(query.category) : 'All shoes';

  function handleSortChange(sort: ProductSort): void {
    setSearchParams(toCatalogSearch({ ...query, sort }));
  }

  return (
    <section className="mx-auto max-w-7xl px-5 py-16 md:px-8 lg:py-24">
      <div className="flex flex-col gap-2">
        <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">{heading}</h1>
        <p className="min-h-6 text-base text-slate" aria-live="polite">
          {status === 'success'
            ? `${products.length} ${products.length === 1 ? 'style' : 'styles'}`
            : null}
        </p>
      </div>

      <div className="mt-8 flex flex-col gap-4 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
        <CategoryFilter query={query} />
        <SortSelect value={query.sort} onChange={handleSortChange} />
      </div>

      <div className="mt-10">
        {status === 'loading' ? <ProductGridSkeleton /> : null}

        {status === 'error' ? (
          <div role="alert" className="flex flex-col items-start gap-4 py-6">
            <h2 className="text-4xl text-ink">We couldn&apos;t load shoes.</h2>
            <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
            <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
              Try again
            </Button>
          </div>
        ) : null}

        {status === 'success' && products.length === 0 ? (
          <CatalogEmptyState category={query.category} />
        ) : null}

        {status === 'success' && products.length > 0 ? <ProductGrid products={products} /> : null}
      </div>
    </section>
  );
}
