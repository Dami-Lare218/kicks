import { type ProductSummary } from '@kicks/shared';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { ProductCard } from '@/features/products/product-card';

interface FeaturedShoesStripProps {
  products: ProductSummary[];
}

export function FeaturedShoesStrip({ products }: FeaturedShoesStripProps): JSX.Element | null {
  if (products.length === 0) {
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
        tabIndex={0}
        className="relative mx-auto mt-10 max-w-7xl snap-x snap-mandatory scroll-px-5 overflow-x-auto px-5 pb-4 focus-ring md:scroll-px-8 md:px-8 lg:overflow-visible"
      >
        <ul className="flex gap-4 md:gap-6 lg:grid lg:grid-cols-5">
          {products.map((product) => (
            <li
              key={product.id}
              className="w-[68%] shrink-0 snap-start sm:w-[42%] md:w-[30%] lg:w-auto"
            >
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
