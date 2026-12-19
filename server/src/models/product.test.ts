import { describe, expect, it } from '@jest/globals';
import { Error as MongooseError, Types } from 'mongoose';

import { Product } from './product.js';

/** A valid product as the seed script writes it (no admin fields). */
function seedLikeProduct(): Record<string, unknown> {
  return {
    name: 'Ikoyi Low',
    slug: 'ikoyi-low',
    description: 'A clean leather low-top.',
    category: 'lifestyle',
    price: 6_200_000,
    imageUrl: '/images/products/ikoyi-low.jpg',
    variants: [
      { size: 40, stock: 8 },
      { size: 41, stock: 0 },
    ],
  };
}

/** Validates without a database: resolves to the failing paths, or [] when valid. */
async function invalidPaths(fields: Record<string, unknown>): Promise<string[]> {
  try {
    await new Product(fields).validate();
    return [];
  } catch (error) {
    if (error instanceof MongooseError.ValidationError) {
      return Object.keys(error.errors).sort();
    }
    throw error;
  }
}

describe('Product model: admin fields', () => {
  it('defaults a new product to active with revision 0 and no archive date', async () => {
    const product = new Product(seedLikeProduct());

    expect(product.archived).toBe(false);
    expect(product.revision).toBe(0);
    expect(product.archivedAt).toBeUndefined();
    expect(await invalidPaths(seedLikeProduct())).toEqual([]);
  });

  it('accepts an archived product with its archive date', async () => {
    const archivedAt = new Date('2026-12-16T10:00:00.000Z');
    const product = new Product({ ...seedLikeProduct(), archived: true, archivedAt, revision: 4 });

    expect(product.archived).toBe(true);
    expect(product.archivedAt).toEqual(archivedAt);
    expect(
      await invalidPaths({ ...seedLikeProduct(), archived: true, archivedAt, revision: 4 }),
    ).toEqual([]);
  });

  it('rejects a negative or fractional revision', async () => {
    expect(await invalidPaths({ ...seedLikeProduct(), revision: -1 })).toEqual(['revision']);
    expect(await invalidPaths({ ...seedLikeProduct(), revision: 1.5 })).toEqual(['revision']);
  });

  it('keeps the existing variant rules: negative or fractional stock is refused', async () => {
    expect(
      await invalidPaths({ ...seedLikeProduct(), variants: [{ size: 40, stock: -1 }] }),
    ).toEqual(['variants.0.stock']);
    expect(
      await invalidPaths({ ...seedLikeProduct(), variants: [{ size: 40, stock: 2.5 }] }),
    ).toEqual(['variants.0.stock']);
  });

  it('keeps the price rule at zero or more whole kobo', async () => {
    expect(await invalidPaths({ ...seedLikeProduct(), price: 0 })).toEqual([]);
    expect(await invalidPaths({ ...seedLikeProduct(), price: -1 })).toEqual(['price']);
    expect(await invalidPaths({ ...seedLikeProduct(), price: 10.5 })).toEqual(['price']);
  });

  it('keeps the reservation structure unchanged', async () => {
    const order = new Types.ObjectId();
    const expiresAt = new Date('2026-12-16T10:30:00.000Z');
    const product = new Product({
      ...seedLikeProduct(),
      reservations: [{ order, size: 40, quantity: 2, expiresAt }],
    });

    expect(product.reservations).toHaveLength(1);
    expect(product.reservations[0]?.order.equals(order)).toBe(true);
    expect(product.reservations[0]?.quantity).toBe(2);
    await expect(product.validate()).resolves.toBeUndefined();
  });

  it('ignores fields outside the schema (strict mode)', () => {
    const product = new Product({ ...seedLikeProduct(), role: 'admin' });

    expect(product.get('role')).toBeUndefined();
  });

  it('indexes the admin table by archived state and last change', () => {
    const indexes = Product.schema.indexes().map(([fields]) => fields);

    expect(indexes).toContainEqual({ archived: 1, updatedAt: -1 });
  });

  it('keeps the existing indexes', () => {
    const indexes = Product.schema.indexes().map(([fields]) => fields);

    expect(indexes).toEqual(
      expect.arrayContaining([
        { slug: 1 },
        { category: 1, price: 1 },
        { createdAt: -1 },
        { 'reservations.expiresAt': 1 },
        { 'reservations.order': 1 },
      ]),
    );
  });
});
