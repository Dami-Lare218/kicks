import { type ProductSummary } from '@kicks/shared';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { ProductCard } from '@/features/products/product-card';
import { type ProductsStatus } from '@/features/products/use-products';

/** How many of the newest products the strip shows: one row of five on desktop. */
export const FEATURED_PRODUCT_COUNT = 5;

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** One card slot: the same widths as the real cards, so nothing shifts when they arrive. */
const SLOT_CLASS = 'w-[68%] shrink-0 snap-start sm:w-[42%] md:w-[30%] lg:w-auto';

interface FeaturedShoesStripProps {
  status: ProductsStatus;
  /** The newest active products, newest first (archived products never reach the API response). */
  products: ProductSummary[];
}

/**
 * "Featured shoes": the newest products from the catalogue. While they load the
 * strip keeps its place with card-shaped placeholders; on an error or with no
 * products it is left out, so the landing page always renders.
 */
export function FeaturedShoesStrip({
  status,
  products,
}: FeaturedShoesStripProps): JSX.Element | null {
  const isLoading = status === 'loading';
  if (!isLoading && (status === 'error' || products.length === 0)) {
    return null;
  }

  return (
    <section aria-labelledby="featured-heading" className="py-16 lg:py-24">
      <div className="mx-auto flex max-w-7xl items-end justify-between gap-6 px-5 md:px-8">
        <h2 id="featured-heading" className="text-4xl text-ink">
          Featured shoes
        </h2>
        <Link
          to="/products"
          className="shrink-0 rounded text-sm font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline"
        >
          Shop all
        </Link>
      </div>

      {/* `relative` makes this scroller the containing block for the cards' absolutely
          positioned screen-reader text (`sr-only`), so it is clipped with the strip
          instead of widening the whole page on small screens. */}
      <div
        role="region"
        aria-label="Featured shoes"
        aria-busy={isLoading}
        tabIndex={0}
        className="relative mx-auto mt-10 max-w-7xl snap-x snap-mandatory scroll-px-5 overflow-x-auto px-5 pb-4 focus-ring md:scroll-px-8 md:px-8 lg:overflow-visible"
      >
        {isLoading ? (
          <>
            <p role="status" className="sr-only">
              Loading shoes
            </p>
            <ul aria-hidden="true" className="flex gap-4 md:gap-6 lg:grid lg:grid-cols-5">
              {Array.from({ length: FEATURED_PRODUCT_COUNT }, (_, index) => (
                <li key={index} className={`flex flex-col gap-4 ${SLOT_CLASS}`}>
                  <div className={`aspect-square ${PULSE}`} />
                  <div className="flex flex-col gap-2">
                    <div className={`h-4 w-3/4 ${PULSE}`} />
                    <div className={`h-4 w-1/2 ${PULSE}`} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <ul className="flex gap-4 md:gap-6 lg:grid lg:grid-cols-5">
            {products.map((product) => (
              <li key={product.id} className={SLOT_CLASS}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
