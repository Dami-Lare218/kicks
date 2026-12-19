// Helpers for the admin product specs (plans/feat/admin-products.md, Phase 2).
// Admins are made by signing up through the public API and then setting the
// role directly in kicks-test, the way `npm run admin:promote` would.
import { randomUUID } from 'node:crypto';

import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';
import mongoose from 'mongoose';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { authHeader, type TempProduct } from '../cart/cart-helpers.ts';
import { loadTestEnv } from '../support/test-env.ts';

export interface AdminVariant {
  size: number;
  stock: number;
}

/** The admin view of a product (shared `AdminProduct`). */
export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  price: number;
  imageUrl?: string;
  images: string[];
  variants: AdminVariant[];
  heldBySize: { size: number; held: number }[];
  archived: boolean;
  archivedAt: string | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

interface AdminProductResponse {
  success: true;
  data: { product: AdminProduct };
}

async function withTestDb<T>(work: (db: mongoose.Connection) => Promise<T>): Promise<T> {
  const connection = await mongoose
    .createConnection(loadTestEnv().mongoUri, { serverSelectionTimeoutMS: 5000 })
    .asPromise();
  try {
    return await work(connection);
  } finally {
    await connection.close();
  }
}

/** Sets a user's role straight in kicks-test (the API can never do this). */
export async function setUserRole(userId: string, role: 'customer' | 'admin'): Promise<void> {
  await withTestDb(async (db) => {
    const result = await db
      .collection('users')
      .updateOne({ _id: new mongoose.Types.ObjectId(userId) }, { $set: { role } });
    expect(result.matchedCount).toBe(1);
  });
}

/** A new account promoted to admin in kicks-test. */
export async function signUpAdmin(
  request: APIRequestContext,
): Promise<{ token: string; userId: string }> {
  const { token, user } = await signUpViaApi(request, { name: 'QA Admin' });
  await setUserRole(user.id, 'admin');
  return { token, userId: user.id };
}

export async function adminGet(
  request: APIRequestContext,
  token: string,
  productId: string,
): Promise<AdminProduct> {
  const response = await request.get(`/api/admin/products/${productId}`, {
    headers: authHeader(token),
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as AdminProductResponse).data.product;
}

/** The body an edit form would send after loading `loaded`, with new sizes. */
export function editBody(
  loaded: AdminProduct,
  variants: AdminVariant[],
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    name: loaded.name,
    description: loaded.description,
    category: loaded.category,
    price: loaded.price,
    ...(loaded.imageUrl ? { imageUrl: loaded.imageUrl } : {}),
    images: loaded.images,
    variants,
    revision: loaded.revision,
    expectedVariants: loaded.variants,
    ...overrides,
  };
}

export async function adminPut(
  request: APIRequestContext,
  token: string,
  productId: string,
  body: Record<string, unknown>,
): Promise<APIResponse> {
  return request.put(`/api/admin/products/${productId}`, {
    headers: authHeader(token),
    data: body,
  });
}

export async function adminArchive(
  request: APIRequestContext,
  token: string,
  productId: string,
): Promise<APIResponse> {
  return request.post(`/api/admin/products/${productId}/archive`, { headers: authHeader(token) });
}

export async function adminRestore(
  request: APIRequestContext,
  token: string,
  productId: string,
): Promise<APIResponse> {
  return request.post(`/api/admin/products/${productId}/restore`, { headers: authHeader(token) });
}

/** A unique slug for a product an admin creates in a test. */
export function qaSlug(): string {
  return `qa-admin-${randomUUID()}`;
}

export async function deleteProductBySlug(slug: string): Promise<void> {
  await withTestDb(async (db) => {
    await db.collection('products').deleteOne({ slug });
  });
}

/** The stored product's stock and holds (holds as { size, quantity }). */
export async function stockAndHolds(product: TempProduct): Promise<{
  variants: AdminVariant[];
  holds: { order: string; size: number; quantity: number }[];
  revision: number | undefined;
}> {
  return withTestDb(async (db) => {
    const doc = await db.collection('products').findOne({ slug: product.slug });
    if (!doc) {
      throw new Error(`Temporary product ${product.slug} is missing`);
    }
    const reservations = (doc.reservations ?? []) as {
      order: mongoose.Types.ObjectId;
      size: number;
      quantity: number;
    }[];
    return {
      variants: (doc.variants as AdminVariant[]).map(({ size, stock }) => ({ size, stock })),
      holds: reservations.map((hold) => ({
        order: hold.order.toString(),
        size: hold.size,
        quantity: hold.quantity,
      })),
      revision: doc.revision as number | undefined,
    };
  });
}

/** Sets a temporary product's price straight in kicks-test (for ₦0 checkout tests). */
export async function setTempProductPrice(product: TempProduct, price: number): Promise<void> {
  await withTestDb(async (db) => {
    await db.collection('products').updateOne({ slug: product.slug }, { $set: { price } });
  });
}

/** Pairs available plus pairs held, per size: what an edit must never lose or invent. */
export function accountedPairs(
  state: Awaited<ReturnType<typeof stockAndHolds>>,
  size: number,
): number {
  const stock = state.variants.find((variant) => variant.size === size)?.stock ?? 0;
  const held = state.holds
    .filter((hold) => hold.size === size)
    .reduce((sum, hold) => sum + hold.quantity, 0);
  return stock + held;
}
