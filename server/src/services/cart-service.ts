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
import { Product } from '../models/product.js';

/** Fields a cart line needs from a product. Stock is read only to work out availability. */
const CART_PRODUCT_FIELDS = 'name slug price imageUrl variants';

/** A cart as read from the database (a lean document). */
export interface StoredCart {
  items: { product: Types.ObjectId; size: number; quantity: number }[];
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

/** True for MongoDB's E11000 error, here from the unique `user` index on carts. */
function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY_CODE;
}

function noMoreStockMessage(size: number): string {
  return `We don't have any more of EU ${size} in stock.`;
}

/** The most pairs of a size one line may hold: stock, capped at the line limit. */
function allowedQuantity(stock: number): number {
  return Math.min(stock, MAX_LINE_QUANTITY);
}

/** The status of a line for a product and size that may no longer exist. */
function lineStatus(
  product: CartProductRecord | undefined,
  stock: number | undefined,
  quantity: number,
): CartItemStatus {
  if (!product || stock === undefined) {
    return 'unavailable';
  }
  if (stock <= 0) {
    return 'sold-out';
  }
  return quantity > stock ? 'exceeds-stock' : 'available';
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
  const status = lineStatus(product, stock, line.quantity);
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
      status === 'available' && stock !== undefined && line.quantity < allowedQuantity(stock),
    lowStock: stock !== undefined && stock > 0 && stock <= LOW_STOCK_THRESHOLD,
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

/** The signed-in user's cart, priced now. A user without a cart gets an empty one. */
export async function getCart(userId: string): Promise<CartView> {
  const cart = await findStoredCart(userId);
  const productIds = (cart?.items ?? []).map((line) => line.product);
  const products =
    productIds.length > 0
      ? await Product.find({ _id: { $in: productIds } })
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

async function findCartProduct(productId: string): Promise<CartProductRecord | null> {
  return Product.findById(productId).select(CART_PRODUCT_FIELDS).lean<CartProductRecord>();
}

function findLine(
  cart: StoredCart | null,
  key: CartItemKey,
): StoredCart['items'][number] | undefined {
  return cart?.items.find(
    (line) => line.product.toString() === key.productId.toLowerCase() && line.size === key.size,
  );
}

/** Rejects a quantity the size cannot supply, without revealing the stock count. */
function assertQuantityAllowed(quantity: number, stock: number, size: number): void {
  if (quantity > MAX_LINE_QUANTITY) {
    throw new HttpError(409, LINE_LIMIT_MESSAGE);
  }
  if (quantity > stock) {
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
    assertQuantityAllowed(quantity, variant.stock, input.size);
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

  const isIncrease = quantity > existing.quantity;
  if (isIncrease) {
    if (variant.stock <= 0) {
      throw new HttpError(409, `EU ${key.size} is sold out. Remove it from your cart.`);
    }
    assertQuantityAllowed(quantity, variant.stock, key.size);
  }

  // Only change the quantity read above, so a concurrent change is not overwritten.
  const result = await Cart.updateOne(
    {
      user: new Types.ObjectId(userId),
      items: {
        $elemMatch: {
          product: new Types.ObjectId(key.productId),
          size: key.size,
          quantity: existing.quantity,
        },
      },
    },
    { $set: { 'items.$.quantity': quantity } },
  );
  if (result.matchedCount === 0) {
    // The line was removed or changed since it was read.
    const latest = findLine(await findStoredCart(userId), key);
    throw latest ? new HttpError(409, CART_CHANGED) : new HttpError(404, NOT_IN_CART);
  }
  return getCart(userId);
}

/** Removes one line from the user's cart. Works for deleted and sold-out products too. */
export async function removeItem(
  userId: string,
  params: { productId?: unknown; size?: unknown },
): Promise<CartView> {
  const key = parseItemKey(params);
  const result = await Cart.updateOne(
    { user: new Types.ObjectId(userId) },
    { $pull: { items: { product: new Types.ObjectId(key.productId), size: key.size } } },
  );
  if (result.modifiedCount === 0) {
    throw new HttpError(404, NOT_IN_CART);
  }
  return getCart(userId);
}
