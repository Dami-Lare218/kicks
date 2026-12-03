import { type ProductSummary } from '@kicks/shared';

/**
 * TEMPORARY placeholder data for the landing page's featured strip.
 * Replace with a fetch of `ProductSummary[]` from the products API once it exists.
 * Prices are in kobo (₦1 = 100 kobo).
 *
 * Images are logo-free stock photos stored in client/public/images/products,
 * cropped to 900x900. Sources are listed in docs/ui.md (Imagery).
 */
export const FEATURED_PRODUCTS: ProductSummary[] = [
  {
    id: 'placeholder-1',
    name: 'Stride Runner 2',
    slug: 'stride-runner-2',
    imageUrl: '/images/products/stride-runner-2.jpg',
    price: 8_500_000,
    category: 'running',
  },
  {
    id: 'placeholder-2',
    name: 'Ikoyi Low',
    slug: 'ikoyi-low',
    imageUrl: '/images/products/ikoyi-low.jpg',
    price: 6_200_000,
    category: 'lifestyle',
  },
  {
    id: 'placeholder-3',
    name: 'Court Classic',
    slug: 'court-classic',
    imageUrl: '/images/products/court-classic.jpg',
    price: 11_000_000,
    category: 'basketball',
  },
  {
    id: 'placeholder-4',
    name: 'Circuit Trainer',
    slug: 'circuit-trainer',
    imageUrl: '/images/products/circuit-trainer.jpg',
    price: 7_450_000,
    category: 'training',
  },
  {
    id: 'placeholder-5',
    name: 'Harbour Canvas',
    slug: 'harbour-canvas',
    imageUrl: '/images/products/harbour-canvas.jpg',
    price: 5_500_000,
    category: 'lifestyle',
  },
];
