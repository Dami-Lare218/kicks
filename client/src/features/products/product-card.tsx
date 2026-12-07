import { type ProductSummary } from '@kicks/shared';
import { Footprints } from 'lucide-react';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { formatPrice } from '@/lib/format-price';
import { cn } from '@/lib/utils';

import { getCategoryLabel } from './category-label';

interface ProductCardProps {
  product: ProductSummary;
}

/** A product tile linking to its detail page: photo, category, name, price and EU sizes. */
export function ProductCard({ product }: ProductCardProps): JSX.Element {
  const isSoldOut = product.sizes.length > 0 && product.sizes.every((size) => !size.inStock);

  return (
    <Link
      to={`/products/${product.slug}`}
      className="group flex flex-col gap-4 rounded focus-ring focus-visible:ring-offset-4"
    >
      <div className="relative aspect-square overflow-hidden rounded bg-shelf">
        {product.imageUrl ? (
          // The product name is already in the link text, so the photo needs no alt text.
          <img
            src={product.imageUrl}
            alt=""
            width={900}
            height={900}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05] motion-reduce:transition-none"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-slate/40">
            <Footprints className="size-12" strokeWidth={1.25} aria-hidden="true" />
            <span className="sr-only">Photo coming soon</span>
          </div>
        )}
        <span className="absolute top-3 left-3 rounded bg-paper/90 px-2 py-1 text-xs font-medium text-ink backdrop-blur-sm">
          {getCategoryLabel(product.category)}
        </span>
        {isSoldOut ? (
          <span className="absolute top-3 right-3 rounded bg-ink px-2 py-1 text-xs font-medium text-paper">
            Sold out
          </span>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-sans text-base font-semibold text-ink [font-stretch:100%] group-hover:underline group-hover:underline-offset-4">
            {product.name}
          </h3>
          <p className="shrink-0 text-base font-semibold text-ink tabular-nums">
            {formatPrice(product.price)}
          </p>
        </div>

        {product.sizes.length > 0 ? (
          <ul className="flex flex-wrap gap-x-2 gap-y-1 text-sm tabular-nums">
            <li aria-hidden="true" className="text-slate">
              EU
            </li>
            {product.sizes.map(({ size, inStock }) => (
              <li key={size} className={cn(inStock ? 'text-ink' : 'text-slate line-through')}>
                <span aria-hidden="true">{size}</span>
                <span className="sr-only">
                  {inStock ? `size ${size}` : `size ${size}, sold out`}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Link>
  );
}
