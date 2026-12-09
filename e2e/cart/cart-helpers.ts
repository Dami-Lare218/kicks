import { randomUUID } from 'node:crypto';

import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from '@playwright/test';
import mongoose from 'mongoose';

import { header } from '../auth/auth-helpers.ts';
import { PRODUCT_FIXTURES } from '../support/seed-products.ts';
import { loadTestEnv } from '../support/test-env.ts';

/** The cart as the API returns it (docs/api.md, Cart). */
export interface ApiCartItem {
  productId: string;
  size: number;
  quantity: number;
  product: { name: string; slug: string; imageUrl?: string } | null;
  unitPrice: number | null;
  lineTotal: number;
  status: 'available' | 'exceeds-stock' | 'sold-out' | 'unavailable';
  canIncrease: boolean;
  lowStock: boolean;
  /** Pairs held by a checkout whose payment is in progress (0 when none). */
  heldQuantity: number;
  heldOrderId: string | null;
}

export interface ApiCart {
  items: ApiCartItem[];
  itemCount: number;
  subtotal: number;
  hasIssues: boolean;
}

interface ProductResponse {
  success: true;
  data: { product: { id: string } };
}

interface CartResponse {
  success: true;
  data: { cart: ApiCart };
}

export interface ApiFailure {
  success: false;
  error: string;
  fieldErrors?: Record<string, string[]>;
}

export function authHeader(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

/** The ID of a catalogue fixture, read through the public product API. */
export async function productIdFor(request: APIRequestContext, slug: string): Promise<string> {
  const response = await request.get(`/api/products/${slug}`);
  expect(response.status()).toBe(200);
  return ((await response.json()) as ProductResponse).data.product.id;
}

export function fixturePrice(slug: string): number {
  const fixture = PRODUCT_FIXTURES.find((product) => product.slug === slug);
  if (!fixture) {
    throw new Error(`No product fixture with slug ${slug}`);
  }
  return fixture.price;
}

export async function getCartViaApi(request: APIRequestContext, token: string): Promise<ApiCart> {
  const response = await request.get('/api/cart', { headers: authHeader(token) });
  expect(response.status()).toBe(200);
  return ((await response.json()) as CartResponse).data.cart;
}

export async function postCartItem(
  request: APIRequestContext,
  token: string,
  data: Record<string, unknown>,
): Promise<APIResponse> {
  return request.post('/api/cart/items', { headers: authHeader(token), data });
}

/** Adds a product and size through the API and expects it to succeed. */
export async function addViaApi(
  request: APIRequestContext,
  token: string,
  productId: string,
  size: number,
  quantity = 1,
): Promise<ApiCart> {
  const response = await postCartItem(request, token, { productId, size, quantity });
  expect(response.status()).toBe(200);
  return ((await response.json()) as CartResponse).data.cart;
}

export async function patchCartItem(
  request: APIRequestContext,
  token: string,
  productId: string,
  size: number | string,
  quantity: unknown,
): Promise<APIResponse> {
  return request.patch(`/api/cart/items/${productId}/${String(size)}`, {
    headers: authHeader(token),
    data: { quantity },
  });
}

export async function deleteCartItem(
  request: APIRequestContext,
  token: string,
  productId: string,
  size: number | string,
): Promise<APIResponse> {
  return request.delete(`/api/cart/items/${productId}/${String(size)}`, {
    headers: authHeader(token),
  });
}

export async function failureOf(response: APIResponse): Promise<ApiFailure> {
  return (await response.json()) as ApiFailure;
}

/** Formats kobo as the client does (en-NG, NGN, no decimals), e.g. ₦255,000. */
export function naira(kobo: number): string {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(kobo / 100);
}

/** The header bag button. Its name is "Cart", "Cart, empty" or "Cart, N items". */
export function cartButton(page: Page): Locator {
  return header(page).getByRole('button', { name: /^Cart\b/ });
}

export function cartDrawer(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Your cart' });
}

export function cartLines(page: Page): Locator {
  return cartDrawer(page).getByRole('list', { name: 'Items in your cart' }).getByRole('listitem');
}

/** The drawer line for a product name and EU size. */
export function cartLine(page: Page, name: string, size: number): Locator {
  return cartLines(page)
    .filter({ hasText: name })
    .filter({ hasText: new RegExp(`EU ${String(size)}(\\D|$)`) });
}

export function quantityOf(line: Locator): Locator {
  return line.getByRole('group', { name: /^Quantity of / }).locator('output');
}

export function increaseButton(line: Locator): Locator {
  return line.getByRole('button', { name: /^Increase quantity of / });
}

export function decreaseButton(line: Locator): Locator {
  return line.getByRole('button', { name: /^Decrease quantity of / });
}

export function removeButton(line: Locator): Locator {
  return line.getByRole('button', { name: /^Remove / });
}

export async function openCart(page: Page): Promise<void> {
  await cartButton(page).click();
  await expect(cartDrawer(page)).toBeVisible();
}

/** The subtotal row of the drawer summary. */
export function subtotalRow(page: Page): Locator {
  return cartDrawer(page)
    .locator('div')
    .filter({ hasText: /^Subtotal/ })
    .last();
}

export interface TempProduct {
  id: string;
  slug: string;
  name: string;
  price: number;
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

/**
 * Inserts a temporary product into the verified kicks-test database only, for
 * scenarios the shared fixtures cannot cover. Delete it with `deleteTempProduct`.
 */
export async function insertTempProduct(
  variants: { size: number; stock: number }[],
  price = 5_000_000,
): Promise<TempProduct> {
  const slug = `qa-temp-${randomUUID()}`;
  const name = `QA Temp ${slug.slice(-6)}`;
  return withTestDb(async (db) => {
    const now = new Date();
    const result = await db.collection('products').insertOne({
      name,
      slug,
      description: 'A temporary product for one cart test.',
      category: 'training',
      price,
      imageUrl: '/images/products/ikoyi-low.jpg',
      images: [],
      variants,
      createdAt: now,
      updatedAt: now,
    });
    return { id: result.insertedId.toString(), slug, name, price };
  });
}

export async function deleteTempProduct(product: TempProduct): Promise<void> {
  await withTestDb(async (db) => {
    await db.collection('products').deleteOne({ slug: product.slug });
  });
}

export async function setTempProductVariants(
  product: TempProduct,
  variants: { size: number; stock: number }[],
): Promise<void> {
  await withTestDb(async (db) => {
    await db.collection('products').updateOne({ slug: product.slug }, { $set: { variants } });
  });
}
