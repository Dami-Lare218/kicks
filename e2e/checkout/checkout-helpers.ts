import { randomUUID } from 'node:crypto';

import { expect, type APIRequestContext, type APIResponse, type Page } from '@playwright/test';
import mongoose from 'mongoose';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { addViaApi, authHeader, type ApiCart, type TempProduct } from '../cart/cart-helpers.ts';
import { FLUTTERWAVE_MOCK_URL, loadTestEnv } from '../support/test-env.ts';

/** How long to wait for the reservation sweeper (it runs every 2 seconds in test). */
export const SWEEP_TIMEOUT_MS = 20_000;
/** Enough sweeper runs for a hold the sweeper must leave alone to have been looked at. */
export const SEVERAL_SWEEPS_MS = 7_000;

export const ADDRESS = {
  fullName: 'Ada Obi',
  phone: '0803 123 4567',
  addressLine1: '12 Allen Avenue',
  city: 'Ikeja',
  state: 'Lagos',
} as const;

export type PaymentMethod = 'flutterwave' | 'cod';

/** The customer's view of an order (docs/api.md). */
export interface ApiOrder {
  id: string;
  number: string;
  items: { productId: string; size: number; quantity: number; lineTotal: number }[];
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  status: string;
  paymentReference: string | null;
  paymentIssue: string | null;
}

interface PlaceOrderResponse {
  success: true;
  data: { order: ApiOrder; payment?: { checkoutUrl: string } };
}

interface OrderResponse {
  success: true;
  data: { order: ApiOrder };
}

export interface PlacedOrder {
  order: ApiOrder;
  checkoutUrl: string | null;
}

export interface Customer {
  token: string;
  userId: string;
}

// ---------------------------------------------------------------------------
// Customers, carts and orders through the public API
// ---------------------------------------------------------------------------

/** A new customer with these lines in their cart. */
export async function customerWithCart(
  request: APIRequestContext,
  lines: { product: TempProduct; size: number; quantity: number }[],
): Promise<Customer> {
  const { token, user } = await signUpViaApi(request);
  for (const line of lines) {
    await addViaApi(request, token, line.product.id, line.size, line.quantity);
  }
  return { token, userId: user.id };
}

export async function postOrder(
  request: APIRequestContext,
  token: string,
  paymentMethod: PaymentMethod,
  checkoutKey: string = randomUUID(),
): Promise<APIResponse> {
  return request.post('/api/orders', {
    headers: authHeader(token),
    data: { checkoutKey, shippingAddress: ADDRESS, paymentMethod },
  });
}

/** Places an order and expects `201`. */
export async function placeOrder(
  request: APIRequestContext,
  token: string,
  paymentMethod: PaymentMethod,
): Promise<PlacedOrder> {
  const response = await postOrder(request, token, paymentMethod);
  expect(response.status()).toBe(201);
  const body = (await response.json()) as PlaceOrderResponse;
  return { order: body.data.order, checkoutUrl: body.data.payment?.checkoutUrl ?? null };
}

export async function getOrderViaApi(
  request: APIRequestContext,
  token: string,
  orderId: string,
): Promise<APIResponse> {
  return request.get(`/api/orders/${orderId}`, { headers: authHeader(token) });
}

export async function orderViaApi(
  request: APIRequestContext,
  token: string,
  orderId: string,
): Promise<ApiOrder> {
  const response = await getOrderViaApi(request, token, orderId);
  expect(response.status()).toBe(200);
  return ((await response.json()) as OrderResponse).data.order;
}

export async function verifyPayment(
  request: APIRequestContext,
  token: string,
  orderId: string,
  data: { transactionId?: string; redirectStatus?: string } = {},
): Promise<APIResponse> {
  return request.post(`/api/orders/${orderId}/payment/verify`, {
    headers: authHeader(token),
    data,
  });
}

/** A Flutterwave webhook delivery. Signed with the test hash unless `signature` says otherwise. */
export async function sendWebhook(
  request: APIRequestContext,
  transactionId: number,
  signature: string | null = loadTestEnv().webhookSecretHash,
): Promise<APIResponse> {
  return request.post('/api/payments/flutterwave/webhook', {
    headers: signature === null ? {} : { 'verif-hash': signature },
    data: {
      event: 'charge.completed',
      data: { id: transactionId, tx_ref: 'ignored-by-the-server', status: 'successful' },
    },
  });
}

/** One cart line, or undefined. */
export function lineOf(
  cart: ApiCart,
  product: TempProduct,
  size: number,
): ApiCart['items'][number] | undefined {
  return cart.items.find((item) => item.productId === product.id && item.size === size);
}

// ---------------------------------------------------------------------------
// The mock Flutterwave server's test controls
// ---------------------------------------------------------------------------

export interface MockTransaction {
  id: number;
  txRef: string;
  status: string;
  amount: number;
  currency: string;
}

export interface MockPayment {
  txRef: string;
  amount: number;
  currency: string;
  link: string;
  disabled: boolean;
}

/**
 * Makes the mock report a transaction for this reference. The amount is in
 * Flutterwave's unit (naira); it defaults to the amount the payment was created for.
 */
export async function mockTransaction(input: {
  txRef: string;
  status: 'successful' | 'failed' | 'pending';
  amount?: number;
  currency?: string;
}): Promise<MockTransaction> {
  const response = await fetch(`${FLUTTERWAVE_MOCK_URL}/__control/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  expect(response.status).toBe(200);
  return (await response.json()) as MockTransaction;
}

/** What the mock was asked to create for this reference (and whether it was disabled). */
export async function mockPayment(txRef: string): Promise<MockPayment> {
  const response = await fetch(
    `${FLUTTERWAVE_MOCK_URL}/__control/payments/${encodeURIComponent(txRef)}`,
  );
  expect(response.status).toBe(200);
  return (await response.json()) as MockPayment;
}

// ---------------------------------------------------------------------------
// The kicks-test database (only through loadTestEnv(), never any other)
// ---------------------------------------------------------------------------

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

function objectId(id: string): mongoose.Types.ObjectId {
  return new mongoose.Types.ObjectId(id);
}

/** An order exactly as stored, including the fields the API never returns. */
export interface StoredOrder {
  _id: mongoose.Types.ObjectId;
  user: mongoose.Types.ObjectId;
  items: { product: mongoose.Types.ObjectId; size: number; quantity: number }[];
  status: string;
  paymentStatus: string;
  stockState: string;
  cartState: string;
  placedAt: Date | null;
  reservationExpiresAt: Date;
  payment?: {
    txRef?: string;
    transactionId?: string | null;
    checkoutLink?: string;
    resolution?: {
      reason?: string;
      flaggedAt?: Date;
      receivedAmountKobo?: number;
      receivedCurrency?: string;
      expectedAmountKobo?: number;
    };
  };
}

export async function storedOrder(orderId: string): Promise<StoredOrder | null> {
  return withTestDb(async (db) =>
    db.collection<StoredOrder>('orders').findOne({ _id: objectId(orderId) }),
  );
}

/** Every order document for a customer, placed or not: for checks that nothing was written. */
export async function countOrdersFor(userId: string): Promise<number> {
  return withTestDb(async (db) =>
    db.collection('orders').countDocuments({ user: objectId(userId) }),
  );
}

/**
 * Placed orders only. Every placement attempt writes its order first as an
 * intent; one that fails is kept as a cancelled, released record with
 * `placedAt: null` that the customer never sees (plans/feat/checkout.md, step 5).
 */
export async function countPlacedOrdersFor(userId: string): Promise<number> {
  return withTestDb(async (db) =>
    db.collection('orders').countDocuments({ user: objectId(userId), placedAt: { $ne: null } }),
  );
}

/** The unplaced intents a customer's failed placements left behind. */
export async function unplacedOrdersFor(userId: string): Promise<StoredOrder[]> {
  return withTestDb(async (db) =>
    db
      .collection<StoredOrder>('orders')
      .find({ user: objectId(userId), placedAt: null })
      .toArray(),
  );
}

interface StoredHold {
  order: mongoose.Types.ObjectId;
  size: number;
  quantity: number;
  expiresAt: Date;
}

interface StoredProduct {
  variants: { size: number; stock: number }[];
  reservations?: StoredHold[];
}

async function storedProduct(product: TempProduct): Promise<StoredProduct> {
  const found = await withTestDb(async (db) =>
    db.collection<StoredProduct>('products').findOne({ slug: product.slug }),
  );
  if (!found) {
    throw new Error(`Temporary product ${product.slug} is missing`);
  }
  return found;
}

export async function stockOf(product: TempProduct, size: number): Promise<number | undefined> {
  return (await storedProduct(product)).variants.find((variant) => variant.size === size)?.stock;
}

/** The holds recorded on a product, as { order id, size, quantity }. */
export async function holdsOn(
  product: TempProduct,
): Promise<{ order: string; size: number; quantity: number }[]> {
  return ((await storedProduct(product)).reservations ?? []).map((hold) => ({
    order: hold.order.toString(),
    size: hold.size,
    quantity: hold.quantity,
  }));
}

const PAST = (): Date => new Date(Date.now() - 60_000);

/**
 * Moves an order's payment window (and its product holds) into the past, as if
 * CHECKOUT_PAYMENT_WINDOW_MINUTES had passed, so the sweeper acts at its next run.
 */
export async function expirePaymentWindow(orderId: string): Promise<void> {
  await withTestDb(async (db) => {
    const id = objectId(orderId);
    await db
      .collection('orders')
      .updateOne({ _id: id }, { $set: { reservationExpiresAt: PAST() } });
    await db
      .collection('products')
      .updateMany(
        { 'reservations.order': id },
        { $set: { 'reservations.$[r].expiresAt': PAST() } },
        { arrayFilters: [{ 'r.order': id }] },
      );
  });
}

/** Moves only the product hold's expiry into the past; the order's own window is untouched. */
export async function expireProductHoldOnly(product: TempProduct, orderId: string): Promise<void> {
  await withTestDb(async (db) => {
    const id = objectId(orderId);
    await db
      .collection('products')
      .updateOne(
        { slug: product.slug },
        { $set: { 'reservations.$[r].expiresAt': PAST() } },
        { arrayFilters: [{ 'r.order': id }] },
      );
  });
}

/**
 * Records an expired hold on a product and takes its stock, in one update, as
 * placement would. Used to simulate a crash that left a hold behind.
 */
export async function insertExpiredHold(
  product: TempProduct,
  orderId: string,
  size: number,
  quantity: number,
): Promise<void> {
  await withTestDb(async (db) => {
    await db.collection<StoredProduct>('products').updateOne(
      { slug: product.slug },
      {
        $inc: { 'variants.$[v].stock': -quantity },
        $push: {
          reservations: { order: objectId(orderId), size, quantity, expiresAt: PAST() },
        },
      },
      { arrayFilters: [{ 'v.size': size }] },
    );
  });
}

/** Inserts an order document directly, to simulate a state a crash left behind. */
export async function insertOrder(input: {
  userId: string;
  product: TempProduct;
  size: number;
  quantity: number;
  paymentMethod: PaymentMethod;
  stockState: string;
  cartState: string;
  status: string;
  paymentStatus: string;
  placedAt: Date | null;
  reservationExpiresAt: Date;
}): Promise<string> {
  const id = new mongoose.Types.ObjectId();
  const total = input.product.price * input.quantity;
  const now = new Date();
  await withTestDb(async (db) => {
    await db.collection('orders').insertOne({
      _id: id,
      user: objectId(input.userId),
      checkoutKey: randomUUID(),
      items: [
        {
          product: objectId(input.product.id),
          name: input.product.name,
          slug: input.product.slug,
          size: input.size,
          quantity: input.quantity,
          unitPrice: input.product.price,
          lineTotal: total,
        },
      ],
      shippingAddress: { ...ADDRESS, phone: '08031234567' },
      subtotal: total,
      deliveryFee: 0,
      total,
      currency: 'NGN',
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      status: input.status,
      stockState: input.stockState,
      cartState: input.cartState,
      reservationExpiresAt: input.reservationExpiresAt,
      placedAt: input.placedAt,
      createdAt: now,
      updatedAt: now,
    });
  });
  return id.toString();
}

/** Marks a cart line as held by an order, as checkout does (C1). */
export async function holdCartLine(
  userId: string,
  product: TempProduct,
  size: number,
  orderId: string,
  heldQuantity: number,
): Promise<void> {
  await withTestDb(async (db) => {
    const result = await db.collection('carts').updateOne(
      { user: objectId(userId) },
      {
        $set: {
          'items.$[h].heldBy': objectId(orderId),
          'items.$[h].heldQuantity': heldQuantity,
        },
      },
      { arrayFilters: [{ 'h.product': objectId(product.id), 'h.size': size }] },
    );
    expect(result.modifiedCount).toBe(1);
  });
}

/** Waits until the stored order matches, e.g. after the sweeper or a webhook. */
export async function waitForOrder(
  orderId: string,
  expected: Partial<Pick<StoredOrder, 'status' | 'paymentStatus' | 'stockState' | 'cartState'>>,
  timeout = SWEEP_TIMEOUT_MS,
): Promise<StoredOrder> {
  await expect
    .poll(
      async () => {
        const order = await storedOrder(orderId);
        return {
          status: order?.status,
          paymentStatus: order?.paymentStatus,
          stockState: order?.stockState,
          cartState: order?.cartState,
        };
      },
      { timeout },
    )
    .toMatchObject(expected);
  const order = await storedOrder(orderId);
  if (!order) {
    throw new Error(`Order ${orderId} is missing`);
  }
  return order;
}

// ---------------------------------------------------------------------------
// The checkout page
// ---------------------------------------------------------------------------

/**
 * Exact labels: a plain getByLabel matches substrings, and "State" also matches
 * the Flutterwave option, whose note mentions a bank "statement".
 */
export async function fillAddress(page: Page): Promise<void> {
  await page.getByLabel('Full name', { exact: true }).fill(ADDRESS.fullName);
  await page.getByLabel('Phone number', { exact: true }).fill(ADDRESS.phone);
  await page.getByLabel('Street address', { exact: true }).fill(ADDRESS.addressLine1);
  await page.getByLabel('City or town', { exact: true }).fill(ADDRESS.city);
  await page.getByLabel('State', { exact: true }).selectOption(ADDRESS.state);
}

export async function choosePayment(page: Page, method: PaymentMethod): Promise<void> {
  const name = method === 'flutterwave' ? /Pay online with Flutterwave/ : /Cash on delivery/;
  await page.getByRole('radio', { name }).check();
}

/** The order ID in a confirmation URL. */
export function orderIdFromUrl(url: string): string {
  const match = /\/checkout\/confirmation\/([a-f\d]{24})/.exec(url);
  if (!match?.[1]) {
    throw new Error(`Not a confirmation URL: ${url}`);
  }
  return match[1];
}
