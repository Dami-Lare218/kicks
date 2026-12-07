import { type ProductSummary } from '@kicks/shared';
import { type JSX } from 'react';

import { ProductCard } from './product-card';

interface ProductGridProps {
  products: ProductSummary[];
}

/** The catalogue grid: 2 columns on mobile, 3 on tablet, 4 on desktop. */
export function ProductGrid({ products }: ProductGridProps): JSX.Element {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.id}>
          <ProductCard product={product} />
        </li>
      ))}
    </ul>
  );
}
