import mongoose from 'mongoose';

import { loadTestEnv } from './test-env.ts';

/**
 * Playwright global setup: loads fixed catalogue fixtures into the isolated
 * kicks-test database before the suite runs. It connects only through
 * `loadTestEnv()`, which refuses anything but the local kicks-test database.
 *
 * The fixtures cover Running, Lifestyle and Basketball and leave Training empty,
 * so the catalogue's empty state can be tested. Product specs only read them.
 */

interface ProductFixture {
  name: string;
  slug: string;
  category: 'running' | 'lifestyle' | 'basketball';
  /** Price in kobo. */
  price: number;
  imageUrl: string;
  /** Extra photos for the detail gallery, after imageUrl. */
  images: string[];
  description: string;
  variants: { size: number; stock: number }[];
}

const EU_SIZES = [39, 40, 41, 42, 43, 44, 45];

function sizesWithStock(stock: number, soldOut: number[] = []): ProductFixture['variants'] {
  return EU_SIZES.map((size) => ({ size, stock: soldOut.includes(size) ? 0 : stock }));
}

/** Oldest first: the last fixture is the newest. */
export const PRODUCT_FIXTURES: ProductFixture[] = [
  {
    name: 'Harbour Canvas',
    slug: 'harbour-canvas',
    description: 'A low canvas everyday shoe with a soft cotton lining.',
    category: 'lifestyle',
    price: 5_500_000,
    imageUrl: '/images/products/harbour-canvas.jpg',
    images: [],
    variants: sizesWithStock(0, EU_SIZES),
  },
  {
    name: 'Court Classic',
    slug: 'court-classic',
    description: 'A high-top basketball shoe with ankle support and a grippy outsole.',
    category: 'basketball',
    price: 11_000_000,
    imageUrl: '/images/products/court-classic.jpg',
    images: [],
    variants: sizesWithStock(4, [45]),
  },
  {
    name: 'Ikoyi Low',
    slug: 'ikoyi-low',
    description: 'A clean leather low-top for everyday wear.',
    category: 'lifestyle',
    price: 6_200_000,
    imageUrl: '/images/products/ikoyi-low.jpg',
    images: [],
    variants: sizesWithStock(8),
  },
  {
    name: 'Stride Runner 2',
    slug: 'stride-runner-2',
    description: 'A light, cushioned road-running shoe for daily miles.',
    category: 'running',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    // The uncropped source photo of stride-runner-2.jpg (docs/ui.md, Imagery): a second view of the same shoe.
    images: ['/images/categories/running.jpg'],
    variants: sizesWithStock(5, [39, 42, 45]),
  },
  {
    name: 'Tempo Racer',
    slug: 'tempo-racer',
    description: 'A fast, lightweight racer for tempo runs and race day.',
    category: 'running',
    price: 9_900_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    images: [],
    variants: sizesWithStock(3),
  },
];

const MINUTE_MS = 60_000;

export default async function seedProductFixtures(): Promise<void> {
  const { mongoUri } = loadTestEnv();
  const connection = await mongoose
    .createConnection(mongoUri, { serverSelectionTimeoutMS: 5000 })
    .asPromise();

  try {
    const products = connection.collection('products');
    await products.deleteMany({});

    const start = Date.now() - PRODUCT_FIXTURES.length * MINUTE_MS;
    await products.insertMany(
      PRODUCT_FIXTURES.map((fixture, index) => {
        const timestamp = new Date(start + index * MINUTE_MS);
        return { ...fixture, createdAt: timestamp, updatedAt: timestamp };
      }),
    );
  } finally {
    await connection.close();
  }
}
