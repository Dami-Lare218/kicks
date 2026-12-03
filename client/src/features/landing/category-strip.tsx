import { PRODUCT_CATEGORIES, type ProductCategory } from '@kicks/shared';
import { ArrowUpRight } from 'lucide-react';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { getCategoryLabel } from '@/features/products/category-label';
import { cn } from '@/lib/utils';

interface CategoryTile {
  /** Logo-free stock photo in client/public/images/categories (sources in docs/ui.md). */
  imageUrl: string;
  /** Focal point of the photo, as a Tailwind object-position class. */
  imagePositionClassName: string;
  /** Grid placement and shape of the tile. */
  layoutClassName: string;
}

const CATEGORY_TILES: Record<ProductCategory, CategoryTile> = {
  running: {
    imageUrl: '/images/categories/running.jpg',
    imagePositionClassName: 'object-[60%_75%]',
    layoutClassName: 'col-span-2 aspect-[16/9] lg:aspect-auto',
  },
  lifestyle: {
    imageUrl: '/images/categories/lifestyle.jpg',
    imagePositionClassName: 'object-[55%_55%]',
    layoutClassName: 'col-span-2 aspect-[4/3] lg:row-span-2 lg:aspect-auto',
  },
  basketball: {
    imageUrl: '/images/categories/basketball.jpg',
    imagePositionClassName: 'object-[60%_80%]',
    layoutClassName: 'aspect-[4/5] lg:aspect-auto',
  },
  training: {
    imageUrl: '/images/categories/training.jpg',
    imagePositionClassName: 'object-[35%_40%]',
    layoutClassName: 'aspect-[4/5] lg:aspect-auto',
  },
};

export function CategoryStrip(): JSX.Element {
  return (
    <section aria-labelledby="categories-heading" className="bg-ink text-paper">
      <div className="mx-auto max-w-7xl px-5 py-16 md:px-8 lg:py-24">
        <h2 id="categories-heading" className="text-4xl">
          Shop by category
        </h2>
        <ul className="mt-10 grid grid-cols-2 gap-3 md:gap-4 lg:grid-cols-4 lg:grid-rows-[repeat(2,18rem)]">
          {PRODUCT_CATEGORIES.map((category) => {
            const tile = CATEGORY_TILES[category];

            return (
              <li key={category} className={tile.layoutClassName}>
                <Link
                  to={`/products?category=${category}`}
                  className="group relative flex size-full overflow-hidden rounded bg-slate focus-ring"
                >
                  <img
                    src={tile.imageUrl}
                    alt=""
                    loading="lazy"
                    className={cn(
                      'absolute inset-0 size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none',
                      tile.imagePositionClassName,
                    )}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-ink/80 via-ink/15 to-transparent"
                  />
                  <span className="relative mt-auto flex w-full items-end justify-between gap-3 p-4 md:p-6">
                    <span className="font-display text-xl font-extrabold [font-stretch:75%] md:text-4xl">
                      {getCategoryLabel(category)}
                    </span>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded bg-danfo text-ink transition-transform duration-300 group-hover:-translate-y-0.5 motion-reduce:transition-none md:size-10">
                      <ArrowUpRight className="size-4 md:size-5" aria-hidden="true" />
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
