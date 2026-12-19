/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose types Date paths as its own NativeDate class, so real `Date` values
 * in query filters (e.g. `{ $lte: now }`) are flagged; they are fully type-checked. */
import { mongo, Types } from 'mongoose';

import {
  cartItemKeySchema,
  LOW_STOCK_THRESHOLD,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  type AddCartItemInput,
  type Cart as CartView,
  type CartItem,
  type CartItemKey,
  type CartItemStatus,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { Cart } from '../models/cart.js';
import { Order } from '../models/order.js';
import { Product } from '../models/product.js';
import { markCartReconciled } from './order-transitions.js';
import { ACTIVE_PRODUCT_FILTER } from './product-visibility.js';

/** Fields a cart line needs from a product. Stock is read only to work out availability. */
const CART_PRODUCT_FIELDS = 'name slug price imageUrl variants';

/** A cart as read from the database (a lean document). */
export interface StoredCart {
  items: {
    product: Types.ObjectId;
    size: number;
    quantity: number;
    /** The order whose checkout holds this line, if any. */
    heldBy?: Types.ObjectId | null;
    /** Pairs that checkout holds; their stock is already reserved for this customer. */
    heldQuantity?: number | null;
  }[];
}

/** A product as read for the cart (a lean document with the cart fields). */
export interface CartProductRecord {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  price: number;
  imageUrl?: string | null;
  variants: { size: number; stock: number }[];
}

const NOT_IN_CART = 'Item not in your cart';
const CART_CHANGED = 'Your cart changed. Please try again.';
const LINE_LIMIT_MESSAGE = `You can have up to ${MAX_LINE_QUANTITY} pairs of one size.`;
const CART_FULL_MESSAGE = `Your cart can hold up to ${MAX_CART_LINES} different items.`;
const DUPLICATE_KEY_CODE = 11000;
/** How long one checkout may hold the per-user checkout lease. */
const CHECKOUT_LEASE_MS = 30_000;
/** How many reconciled order IDs a cart remembers. */
const APPLIED_ORDERS_LIMIT = 50;

/** True for MongoDB's E11000 error, here from the unique `user` index on carts. */
function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY_CODE;
}

function noMoreStockMessage(size: number): string {
  return `We don't have any more of EU ${size} in stock.`;
}

/** Why a held line can't be lowered below its hold or removed. */
export function heldLineMessage(heldQuantity: number, size: number): string {
  const pairs = heldQuantity === 1 ? '1 pair' : `${heldQuantity} pairs`;
  const verb = heldQuantity === 1 ? 'is' : 'are';
  return `${pairs} of EU ${size} ${verb} in a payment in progress. You can change them when the payment finishes or is cancelled.`;
}

/** Pairs of a line held by an active checkout (0 when none). */
function heldPairs(line: StoredCart['items'][number]): number {
  return line.heldBy ? (line.heldQuantity ?? 0) : 0;
}

/**
 * The status of a line for a product and size that may no longer exist. Held
 * pairs are already reserved for this customer, so only the pairs beyond the
 * hold are compared with the stock left.
 */
function lineStatus(
  product: CartProductRecord | undefined,
  stock: number | undefined,
  quantity: number,
  held: number,
): CartItemStatus {
  if (!product || stock === undefined) {
    return 'unavailable';
  }
  const needed = quantity - held;
  if (needed <= 0) {
    return 'available';
  }
  if (stock <= 0) {
    return 'sold-out';
  }
  return needed > stock ? 'exceeds-stock' : 'available';
}

/**
 * Prices and checks one stored line against the current product. Only
 * availability is exposed (`status`, `canIncrease`, `lowStock`), never the stock count.
 */
export function toCartItem(
  line: StoredCart['items'][number],
  product: CartProductRecord | undefined,
): CartItem {
  const stock = product?.variants.find((variant) => variant.size === line.size)?.stock;
  const held = heldPairs(line);
  const status = lineStatus(product, stock, line.quantity, held);
  const unitPrice = product ? product.price : null;

  return {
    productId: line.product.toString(),
    size: line.size,
    quantity: line.quantity,
    product: product
      ? {
          name: product.name,
          slug: product.slug,
          ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
        }
      : null,
    unitPrice,
    lineTotal: unitPrice === null ? 0 : unitPrice * line.quantity,
    status,
    canIncrease:
      status === 'available' &&
      stock !== undefined &&
      line.quantity < MAX_LINE_QUANTITY &&
      line.quantity - held < stock,
    lowStock: stock !== undefined && stock > 0 && stock <= LOW_STOCK_THRESHOLD,
    heldQuantity: held,
    heldOrderId: held > 0 && line.heldBy ? line.heldBy.toString() : null,
  };
}

/** Builds the customer's cart view. Only `available` lines count towards the totals. */
export function toCartView(cart: StoredCart | null, products: CartProductRecord[]): CartView {
  const byId = new Map(products.map((product) => [product._id.toString(), product]));
  const items = (cart?.items ?? []).map((line) =>
    toCartItem(line, byId.get(line.product.toString())),
  );
  const available = items.filter((item) => item.status === 'available');

  return {
    items,
    itemCount: available.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: available.reduce((sum, item) => sum + item.lineTotal, 0),
    hasIssues: available.length !== items.length,
  };
}

async function findStoredCart(userId: string): Promise<StoredCart | null> {
  return Cart.findOne({ user: new Types.ObjectId(userId) })
    .select('items')
    .lean<StoredCart>();
}

/**
 * C1: locks the ordered quantities of every ordered line for one order, in one
 * conditional update. Each line must still hold exactly the quantity that was
 * read and have no other hold, so the holds land on all lines or on none.
 * Returns false when the cart changed since it was read.
 */
export async function holdCartLines(
  userId: string,
  orderId: Types.ObjectId,
  lines: { product: Types.ObjectId; size: number; quantity: number }[],
): Promise<boolean> {
  if (lines.length === 0) {
    return false;
  }
  const set: Record<string, unknown> = {};
  const arrayFilters = lines.map((line, index) => {
    set[`items.$[h${index}].heldBy`] = orderId;
    set[`items.$[h${index}].heldQuantity`] = line.quantity;
    return { [`h${index}.product`]: line.product, [`h${index}.size`]: line.size };
  });

  const result = await Cart.updateOne(
    {
      user: new Types.ObjectId(userId),
      $and: lines.map((line) => ({
        items: {
          $elemMatch: {
            product: line.product,
            size: line.size,
            quantity: line.quantity,
            heldBy: null,
          },
        },
      })),
    },
    { $set: set },
    { arrayFilters },
  );
  return result.modifiedCount === 1;
}

/** C2: clears one order's holds from the cart; the lines keep their quantities. Safe to repeat. */
export async function releaseCartHolds(userId: string, orderId: Types.ObjectId): Promise<void> {
  await Cart.updateOne(
    { user: new Types.ObjectId(userId), 'items.heldBy': orderId },
    { $unset: { 'items.$[h].heldBy': '', 'items.$[h].heldQuantity': '' } },
    { arrayFilters: [{ 'h.heldBy': orderId }] },
  );
}

/**
 * T13 (cart part): takes an order's held pairs out of the cart in one atomic,
 * idempotent pipeline update. Only lines held by this order change: each loses
 * exactly `heldQuantity` (never below 0), loses its hold, and is removed at 0.
 * Lines added or raised during payment keep their extra pairs. The update only
 * applies while `appliedOrders` lacks this order and adds it in the same write,
 * so an order is never subtracted twice.
 *
 * Mongoose 9 rejects pipeline updates unless `updatePipeline: true` is passed,
 * and does not cast pipeline stages, so IDs are passed as ObjectIds already.
 */
export async function reconcileCartForOrder(
  userId: string,
  orderId: Types.ObjectId,
): Promise<void> {
  await Cart.updateOne(
    { user: new Types.ObjectId(userId), appliedOrders: { $ne: orderId } },
    [
      {
        $set: {
          items: {
            $filter: {
              input: {
                $map: {
                  input: '$items',
                  as: 'line',
                  in: {
                    $cond: [
                      { $eq: ['$$line.heldBy', orderId] },
                      {
                        product: '$$line.product',
                        size: '$$line.size',
                        quantity: {
                          $max: [
                            0,
                            {
                              $subtract: [
                                '$$line.quantity',
                                { $ifNull: ['$$line.heldQuantity', 0] },
                              ],
                            },
                          ],
                        },
                      },
                      '$$line',
                    ],
                  },
                },
              },
              as: 'line',
              cond: { $gt: ['$$line.quantity', 0] },
            },
          },
          appliedOrders: {
            $slice: [
              { $concatArrays: [{ $ifNull: ['$appliedOrders', []] }, [orderId]] },
              -APPLIED_ORDERS_LIMIT,
            ],
          },
          updatedAt: '$$NOW',
        },
      },
    ],
    { updatePipeline: true, timestamps: false },
  );
}

/** T13: reconciles the cart for an order, then marks the order reconciled. Safe to repeat. */
export async function finishCartReconcile(userId: string, orderId: Types.ObjectId): Promise<void> {
  await reconcileCartForOrder(userId, orderId);
  await markCartReconciled(orderId);
}

/**
 * Before the cart is read: finishes any reconciliation a crash left pending for
 * this customer (so lines that were already ordered never show again), and
 * clears holds whose order was released or no longer exists.
 */
async function settleCart(userId: string): Promise<void> {
  const user = new Types.ObjectId(userId);
  const pending = await Order.find({ user, cartState: 'pending' })
    .select('_id')
    .lean<{ _id: Types.ObjectId }[]>();
  for (const order of pending) {
    await finishCartReconcile(userId, order._id);
  }

  const cart = await findStoredCart(userId);
  const heldIds = new Map<string, Types.ObjectId>();
  for (const line of cart?.items ?? []) {
    if (line.heldBy) {
      heldIds.set(line.heldBy.toString(), line.heldBy);
    }
  }
  if (heldIds.size === 0) {
    return;
  }

  const orders = await Order.find({ _id: { $in: [...heldIds.values()] }, user })
    .select('stockState')
    .lean<{ _id: Types.ObjectId; stockState: string }[]>();
  const live = new Map(orders.map((order) => [order._id.toString(), order.stockState]));
  for (const [id, orderId] of heldIds) {
    const state = live.get(id);
    if (state === undefined || state === 'released') {
      await releaseCartHolds(userId, orderId);
    }
  }
}

/**
 * Takes the per-user checkout lease for 30 seconds. Returns a token to release
 * it with, `'locked'` while another checkout holds it, or `'no-cart'`.
 */
export async function acquireCheckoutLease(
  userId: string,
  now: Date,
): Promise<Date | 'locked' | 'no-cart'> {
  const user = new Types.ObjectId(userId);
  const until = new Date(now.getTime() + CHECKOUT_LEASE_MS);
  const result = await Cart.updateOne(
    { user, $or: [{ checkoutLockedUntil: null }, { checkoutLockedUntil: { $lte: now } }] },
    { $set: { checkoutLockedUntil: until } },
  );
  if (result.matchedCount === 1) {
    return until;
  }
  return (await Cart.exists({ user })) ? 'locked' : 'no-cart';
}

/** Releases the checkout lease, only if it is still the one this request took. */
export async function releaseCheckoutLease(userId: string, token: Date): Promise<void> {
  await Cart.updateOne(
    { user: new Types.ObjectId(userId), checkoutLockedUntil: token },
    { $unset: { checkoutLockedUntil: '' } },
  );
}

/** The signed-in user's cart, priced now. A user without a cart gets an empty one. */
export async function getCart(userId: string): Promise<CartView> {
  await settleCart(userId);
  const cart = await findStoredCart(userId);
  const productIds = (cart?.items ?? []).map((line) => line.product);
  const products =
    productIds.length > 0
      ? await Product.find({ ...ACTIVE_PRODUCT_FILTER, _id: { $in: productIds } })
          .select(CART_PRODUCT_FIELDS)
          .lean<CartProductRecord[]>()
      : [];
  return toCartView(cart, products);
}

/** Path params are untrusted: a malformed product ID or size cannot be in any cart. */
function parseItemKey(params: { productId?: unknown; size?: unknown }): CartItemKey {
  const parsed = cartItemKeySchema.safeParse(params);
  if (!parsed.success) {
    throw new HttpError(404, NOT_IN_CART);
  }
  return parsed.data;
}

/** An active product for a cart change. An archived product counts as not found. */
async function findCartProduct(productId: string): Promise<CartProductRecord | null> {
  return Product.findOne({ ...ACTIVE_PRODUCT_FILTER, _id: productId })
    .select(CART_PRODUCT_FIELDS)
    .lean<CartProductRecord>();
}

function findLine(
  cart: StoredCart | null,
  key: CartItemKey,
): StoredCart['items'][number] | undefined {
  return cart?.items.find(
    (line) => line.product.toString() === key.productId.toLowerCase() && line.size === key.size,
  );
}

/**
 * Rejects a quantity the size cannot supply, without revealing the stock count.
 * Held pairs are already reserved for this customer, so the stock check covers
 * only the pairs beyond the hold; the line limit covers the whole line.
 */
function assertQuantityAllowed(quantity: number, stock: number, size: number, held = 0): void {
  if (quantity > MAX_LINE_QUANTITY) {
    throw new HttpError(409, LINE_LIMIT_MESSAGE);
  }
  if (quantity - held > stock) {
    throw new HttpError(409, noMoreStockMessage(size));
  }
}

/**
 * Adds pairs of one product in one size to the user's cart. An existing line
 * for the same product and size is increased instead of duplicated.
 */
export async function addItem(userId: string, input: AddCartItemInput): Promise<CartView> {
  const product = await findCartProduct(input.productId);
  if (!product) {
    throw new HttpError(404, 'Product not found');
  }

  const variant = product.variants.find((option) => option.size === input.size);
  if (!variant) {
    throw new HttpError(400, 'Validation failed', {
      size: ['This shoe is not made in that size'],
    });
  }
  if (variant.stock <= 0) {
    throw new HttpError(409, `EU ${input.size} is sold out.`);
  }

  const user = new Types.ObjectId(userId);
  const productId = new Types.ObjectId(input.productId);
  const cart = await findStoredCart(userId);
  const existing = findLine(cart, { productId: input.productId, size: input.size });

  if (existing) {
    const quantity = existing.quantity + input.quantity;
    // C5: held pairs count as already reserved; the 10-pair limit covers the whole line.
    assertQuantityAllowed(quantity, variant.stock, input.size, heldPairs(existing));
    // Only update the quantity read above, so a concurrent change is not overwritten.
    const result = await Cart.updateOne(
      {
        user,
        items: {
          $elemMatch: { product: productId, size: input.size, quantity: existing.quantity },
        },
      },
      { $set: { 'items.$.quantity': quantity } },
    );
    if (result.matchedCount === 0) {
      throw new HttpError(409, CART_CHANGED);
    }
    return getCart(userId);
  }

  assertQuantityAllowed(input.quantity, variant.stock, input.size);
  if ((cart?.items.length ?? 0) >= MAX_CART_LINES) {
    throw new HttpError(409, CART_FULL_MESSAGE);
  }

  const line = { product: productId, size: input.size, quantity: input.quantity };
  let result: Awaited<ReturnType<typeof Cart.updateOne>>;
  try {
    // Push only if the line is still absent and the cart is not full. A user
    // without a cart gets one created (upsert). If a competing first add creates
    // it in the meantime, this filter no longer matches, the insert hits the
    // unique `user` index, and the customer is asked to try again: the line is
    // never pushed twice.
    result = await Cart.updateOne(
      {
        user,
        items: { $not: { $elemMatch: { product: productId, size: input.size } } },
        [`items.${MAX_CART_LINES - 1}`]: { $exists: false },
      },
      { $push: { items: line } },
      { upsert: cart === null, runValidators: true },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, CART_CHANGED);
    }
    throw error;
  }
  if (result.matchedCount === 0 && result.upsertedCount === 0) {
    throw new HttpError(409, CART_CHANGED);
  }
  return getCart(userId);
}

/**
 * Sets the quantity of one line in the user's cart. Lowering a quantity is
 * always allowed, even when the result is still above the stock left, so an
 * over-stock line can be brought down step by step (it stays flagged until it
 * fits). Raising a quantity must fit the stock and the per-size limit.
 */
export async function updateItemQuantity(
  userId: string,
  params: { productId?: unknown; size?: unknown },
  quantity: number,
): Promise<CartView> {
  const key = parseItemKey(params);
  const cart = await findStoredCart(userId);
  const existing = findLine(cart, key);
  if (!existing) {
    throw new HttpError(404, NOT_IN_CART);
  }

  const product = await findCartProduct(key.productId);
  const variant = product?.variants.find((option) => option.size === key.size);
  if (!product || !variant) {
    throw new HttpError(409, 'This shoe is no longer available. Remove it from your cart.');
  }

  // C3: pairs held by a checkout in progress can't be lowered.
  const held = heldPairs(existing);
  if (quantity < held) {
    throw new HttpError(409, heldLineMessage(held, key.size));
  }

  const isIncrease = quantity > existing.quantity;
  if (isIncrease) {
    if (variant.stock <= 0) {
      throw new HttpError(409, `EU ${key.size} is sold out. Remove it from your cart.`);
    }
    assertQuantityAllowed(quantity, variant.stock, key.size, held);
  }

  // Only change the quantity read above, so a concurrent change is not overwritten.
  // The hold guard is part of the filter, so a hold that lands meanwhile is never undercut.
  const result = await Cart.updateOne(
    {
      user: new Types.ObjectId(userId),
      items: {
        $elemMatch: {
          product: new Types.ObjectId(key.productId),
          size: key.size,
          quantity: existing.quantity,
          $or: [{ heldBy: null }, { heldQuantity: { $lte: quantity } }],
        },
      },
    },
    { $set: { 'items.$.quantity': quantity } },
  );
  if (result.matchedCount === 0) {
    // The line was removed, changed or locked since it was read.
    const latest = findLine(await findStoredCart(userId), key);
    if (!latest) {
      throw new HttpError(404, NOT_IN_CART);
    }
    const latestHeld = heldPairs(latest);
    throw new HttpError(
      409,
      quantity < latestHeld ? heldLineMessage(latestHeld, key.size) : CART_CHANGED,
    );
  }
  return getCart(userId);
}

/**
 * Removes one line from the user's cart. Works for deleted and sold-out products
 * too, but not for a line held by a checkout whose payment is in progress.
 */
export async function removeItem(
  userId: string,
  params: { productId?: unknown; size?: unknown },
): Promise<CartView> {
  const key = parseItemKey(params);
  // C4: a line held by a checkout in progress can't be removed.
  // The removable line is part of the filter and the result is read from
  // matchedCount: timestamps add `updatedAt` to every update, so modifiedCount
  // would be 1 even when the $pull removed nothing.
  const removable = { product: new Types.ObjectId(key.productId), size: key.size, heldBy: null };
  const result = await Cart.updateOne(
    { user: new Types.ObjectId(userId), items: { $elemMatch: removable } },
    { $pull: { items: removable } },
  );
  if (result.matchedCount === 0) {
    const latest = findLine(await findStoredCart(userId), key);
    const held = latest ? heldPairs(latest) : 0;
    throw held > 0
      ? new HttpError(409, heldLineMessage(held, key.size))
      : new HttpError(404, NOT_IN_CART);
  }
  return getCart(userId);
}
