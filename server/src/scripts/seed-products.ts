/**
 * Seeds the development catalogue with five products that match the licensed
 * photos in client/public/images/products (docs/ui.md, Imagery).
 *
 * Run it yourself:  npm run seed:products --workspace=@kicks/server
 *
 * - Uses server/.env through the single cached connection (config/database.ts).
 * - Inserts or updates by slug, so running it again never creates duplicates.
 * - Refuses to run when NODE_ENV=production or against a test database
 *   (E2E tests load their own fixtures into kicks-test).
 * - Logs only the database name and counts, never the connection string.
 */
import mongoose from 'mongoose';

import { connectToDatabase, disconnectFromDatabase } from '../config/database.js';
import { Product, type ProductFields } from '../models/product.js';

type SeedProduct = Pick<
  ProductFields,
  'name' | 'slug' | 'description' | 'category' | 'price' | 'imageUrl'
> & { variants: { size: number; stock: number }[] };

const EU_SIZES = [39, 40, 41, 42, 43, 44, 45];

/** Every EU size with the same stock, except the sizes listed as sold out. */
function sizesWithStock(stock: number, soldOut: number[] = []): SeedProduct['variants'] {
  return EU_SIZES.map((size) => ({ size, stock: soldOut.includes(size) ? 0 : stock }));
}

/** Prices are in kobo (₦1 = 100 kobo). Listed oldest first, so the last one is "newest". */
const SEED_PRODUCTS: SeedProduct[] = [
  {
    name: 'Harbour Canvas',
    slug: 'harbour-canvas',
    description: 'A low canvas everyday shoe with a soft cotton lining.',
    category: 'lifestyle',
    price: 5_500_000,
    imageUrl: '/images/products/harbour-canvas.jpg',
    variants: sizesWithStock(0, EU_SIZES),
  },
  {
    name: 'Circuit Trainer',
    slug: 'circuit-trainer',
    description: 'A stable, flat-soled trainer for gym and circuit sessions.',
    category: 'training',
    price: 7_450_000,
    imageUrl: '/images/products/circuit-trainer.jpg',
    variants: sizesWithStock(6),
  },
  {
    name: 'Court Classic',
    slug: 'court-classic',
    description: 'A high-top basketball shoe with ankle support and a grippy outsole.',
    category: 'basketball',
    price: 11_000_000,
    imageUrl: '/images/products/court-classic.jpg',
    variants: sizesWithStock(4, [45]),
  },
  {
    name: 'Ikoyi Low',
    slug: 'ikoyi-low',
    description: 'A clean leather low-top for everyday wear.',
    category: 'lifestyle',
    price: 6_200_000,
    imageUrl: '/images/products/ikoyi-low.jpg',
    variants: sizesWithStock(8),
  },
  {
    name: 'Stride Runner 2',
    slug: 'stride-runner-2',
    description: 'A light, cushioned road-running shoe for daily miles.',
    category: 'running',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    variants: sizesWithStock(5, [39, 42, 45]),
  },
];

function assertSafeTarget(): void {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed: NODE_ENV is production.');
  }
}

function assertNotTestDatabase(databaseName: string): void {
  if (/test/i.test(databaseName)) {
    throw new Error(
      `Refusing to seed "${databaseName}": it looks like a test database. E2E tests load their own fixtures.`,
    );
  }
}

async function seedProducts(): Promise<void> {
  assertSafeTarget();
  await connectToDatabase();

  const databaseName = mongoose.connection.name;
  assertNotTestDatabase(databaseName);
  console.log(`[seed] seeding ${SEED_PRODUCTS.length} products into database "${databaseName}"`);

  let created = 0;
  let updated = 0;
  for (const product of SEED_PRODUCTS) {
    const result = await Product.updateOne(
      { slug: product.slug },
      { $set: product },
      { upsert: true, runValidators: true },
    );
    if (result.upsertedCount > 0) {
      created += 1;
    } else {
      updated += 1;
    }
  }

  console.log(`[seed] done: ${created} created, ${updated} updated`);
}

try {
  await seedProducts();
} catch (error) {
  console.error(`[seed] failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  process.exitCode = 1;
} finally {
  await disconnectFromDatabase();
}
