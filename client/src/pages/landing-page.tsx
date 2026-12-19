import { type JSX } from 'react';

import { CategoryStrip } from '@/features/landing/category-strip';
import {
  FEATURED_PRODUCT_COUNT,
  FeaturedShoesStrip,
} from '@/features/landing/featured-shoes-strip';
import { HeroSection } from '@/features/landing/hero-section';
import { useProducts } from '@/features/products/use-products';

/** The newest catalogue products; archived products are never in the API response. */
const NEWEST_PRODUCTS = { sort: 'newest' } as const;

export function LandingPage(): JSX.Element {
  const { status, products } = useProducts(NEWEST_PRODUCTS);

  return (
    <>
      <HeroSection />
      <FeaturedShoesStrip status={status} products={products.slice(0, FEATURED_PRODUCT_COUNT)} />
      <CategoryStrip />
    </>
  );
}
