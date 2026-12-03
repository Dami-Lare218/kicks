import { type ProductSummary } from '@kicks/shared';
import { Footprints } from 'lucide-react';
import { type JSX } from 'react';

import { formatPrice } from '@/lib/format-price';

import { getCategoryLabel } from './category-label';

interface ProductCardProps {
  product: ProductSummary;
}

export function ProductCard({ product }: ProductCardProps): JSX.Element {
  return (
    <article className="group flex flex-col gap-4">
      <div className="relative aspect-square overflow-hidden rounded bg-shelf">
        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            width={900}
            height={900}
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05] motion-reduce:transition-none"
          />
        ) : (
          <div
            role="img"
            aria-label={`${product.name}, photo coming soon`}
            className="flex size-full items-center justify-center text-slate/40"
          >
            <Footprints className="size-12" strokeWidth={1.25} aria-hidden="true" />
          </div>
        )}
        <span className="absolute top-3 left-3 rounded bg-paper/90 px-2 py-1 text-xs font-medium text-ink backdrop-blur-sm">
          {getCategoryLabel(product.category)}
        </span>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-sans text-base font-semibold text-ink [font-stretch:100%]">
          {product.name}
        </h3>
        <p className="shrink-0 text-base font-semibold text-ink tabular-nums">
          {formatPrice(product.price)}
        </p>
      </div>
    </article>
  );
}
