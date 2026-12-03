import { type JSX } from 'react';

import { CategoryStrip } from '@/features/landing/category-strip';
import { FEATURED_PRODUCTS } from '@/features/landing/featured-products';
import { FeaturedShoesStrip } from '@/features/landing/featured-shoes-strip';
import { HeroSection } from '@/features/landing/hero-section';

export function LandingPage(): JSX.Element {
  return (
    <>
      <HeroSection />
      <FeaturedShoesStrip products={FEATURED_PRODUCTS} />
      <CategoryStrip />
    </>
  );
}
