import type { Types } from 'mongoose';

import { Product } from '../models/product.js';
import { ACTIVE_PRODUCT_FILTER } from './product-visibility.js';

/**
 * Stock holds for checkout. Stock lives only in `variants[].stock`; every hold
 * is also recorded in the product's `reservations`, in the same single-document
 * update that takes the stock. Restoring or committing a hold is conditional on
 * its record still being there and removes the record in the same update, so
 * each hold is released or committed exactly once, however often it is retried.
 */

/** One stock hold as recorded on a product. */
export interface StockHold {
  order: Types.ObjectId;
  size: number;
  quantity: number;
  expiresAt: Date;
}

interface ProductHolds {
  _id: Types.ObjectId;
  reservations?: StockHold[] | null;
}

export interface LineToReserve {
  product: Types.ObjectId;
  size: number;
  quantity: number;
}

/**
 * Takes `quantity` pairs of one size for an order and records the hold, in one
 * atomic update. Returns false when there is not enough stock (stock never goes
 * below 0), when this order already holds this size (a retried line is never
 * reserved twice), or when the product was archived after the cart was read.
 */
export async function reserveLine(
  orderId: Types.ObjectId,
  line: LineToReserve,
  expiresAt: Date,
): Promise<boolean> {
  const result = await Product.updateOne(
    {
      ...ACTIVE_PRODUCT_FILTER,
      _id: line.product,
      variants: { $elemMatch: { size: line.size, stock: { $gte: line.quantity } } },
      reservations: { $not: { $elemMatch: { order: orderId, size: line.size } } },
    },
    {
      $inc: { 'variants.$[v].stock': -line.quantity },
      $push: {
        reservations: { order: orderId, size: line.size, quantity: line.quantity, expiresAt },
      },
    },
    { arrayFilters: [{ 'v.size': line.size, 'v.stock': { $gte: line.quantity } }] },
  );
  return result.modifiedCount === 1;
}

/**
 * Restores one recorded hold's stock and removes the record, together. If the
 * size was deleted from the product meanwhile, only the record is removed.
 */
export async function releaseHold(productId: Types.ObjectId, hold: StockHold): Promise<void> {
  const restored = await Product.updateOne(
    {
      _id: productId,
      reservations: { $elemMatch: { order: hold.order, size: hold.size } },
      'variants.size': hold.size,
    },
    {
      $inc: { 'variants.$[v].stock': hold.quantity },
      $pull: { reservations: { order: hold.order, size: hold.size } },
    },
    { arrayFilters: [{ 'v.size': hold.size }] },
  );
  if (restored.matchedCount === 0) {
    await Product.updateOne(
      {
        _id: productId,
        reservations: { $elemMatch: { order: hold.order, size: hold.size } },
        'variants.size': { $ne: hold.size },
      },
      { $pull: { reservations: { order: hold.order, size: hold.size } } },
    );
  }
}

/** Removes one recorded hold without restoring stock: the pairs stay sold. */
export async function dropHoldRecord(productId: Types.ObjectId, hold: StockHold): Promise<void> {
  await Product.updateOne(
    { _id: productId },
    { $pull: { reservations: { order: hold.order, size: hold.size } } },
  );
}

async function findProductsHeldBy(orderId: Types.ObjectId): Promise<ProductHolds[]> {
  return Product.find({ 'reservations.order': orderId })
    .select('reservations')
    .lean<ProductHolds[]>();
}

/**
 * Releases every hold an order has (T12, product part). Products are found by
 * their records, so this also releases holds taken after a sweeper claim.
 */
export async function releaseHolds(orderId: Types.ObjectId): Promise<void> {
  const products = await findProductsHeldBy(orderId);
  for (const product of products) {
    for (const hold of product.reservations ?? []) {
      if (hold.order.equals(orderId)) {
        await releaseHold(product._id, hold);
      }
    }
  }
}

/** Commits every hold an order has (T11, product part): the records go, the stock stays taken. */
export async function commitHolds(orderId: Types.ObjectId): Promise<void> {
  await Product.updateMany(
    { 'reservations.order': orderId },
    { $pull: { reservations: { order: orderId } } },
  );
}

/** Moves the expiry recorded on an order's holds (used only to find forgotten holds). */
export async function extendHolds(orderId: Types.ObjectId, expiresAt: Date): Promise<void> {
  await Product.updateMany(
    { 'reservations.order': orderId },
    { $set: { 'reservations.$[r].expiresAt': expiresAt } },
    { arrayFilters: [{ 'r.order': orderId }] },
  );
}

/** An expired hold found by the safety net, with the product it is on. */
export interface ExpiredHold {
  productId: Types.ObjectId;
  hold: StockHold;
  /** The owning order's state when read, or null if the order is missing. */
  orderState: string | null;
}

/** Order states whose holds belong to the order pass of the sweeper, not the safety net. */
const ORDER_PASS_STATES = ['reserving', 'reserved'];

/**
 * Expired holds whose order is not `reserving` or `reserved` (or is missing),
 * oldest expiry first: the sweeper's safety net. Holds the order pass owns are
 * filtered out in the query, so they can never fill the batch and starve real
 * orphans. Mongoose does not cast aggregation pipelines, so the date and IDs
 * are passed as their real types.
 */
export async function findOrphanedExpiredHolds(
  now: Date,
  limit: number,
  orderCollection: string,
): Promise<ExpiredHold[]> {
  const rows = await Product.aggregate<{
    _id: Types.ObjectId;
    hold: StockHold;
    owner: { stockState?: string }[];
  }>([
    { $match: { 'reservations.expiresAt': { $lte: now } } },
    { $unwind: '$reservations' },
    { $match: { 'reservations.expiresAt': { $lte: now } } },
    {
      $lookup: {
        from: orderCollection,
        localField: 'reservations.order',
        foreignField: '_id',
        pipeline: [{ $project: { stockState: 1 } }],
        as: 'owner',
      },
    },
    { $match: { 'owner.stockState': { $nin: ORDER_PASS_STATES } } },
    { $sort: { 'reservations.expiresAt': 1, _id: 1 } },
    { $limit: limit },
    { $project: { hold: '$reservations', owner: 1 } },
  ]);

  return rows.map((row) => ({
    productId: row._id,
    hold: row.hold,
    orderState: row.owner[0]?.stockState ?? null,
  }));
}
