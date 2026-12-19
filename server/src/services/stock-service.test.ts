import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';

import type { StockHold } from './stock-service.js';

interface UpdateResult {
  matchedCount: number;
  modifiedCount: number;
}

interface HeldProduct {
  _id: Types.ObjectId;
  reservations: StockHold[];
}

interface FindQuery {
  select: jest.Mock<(fields: string) => FindQuery>;
  lean: jest.Mock<() => Promise<HeldProduct[]>>;
}

const aggregate = jest.fn<(pipeline: Record<string, unknown>[]) => Promise<unknown[]>>();
const updateOne =
  jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options?: Record<string, unknown>,
    ) => Promise<UpdateResult>
  >();
const updateMany =
  jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options?: Record<string, unknown>,
    ) => Promise<UpdateResult>
  >();
const findQuery: FindQuery = { select: jest.fn(), lean: jest.fn() };
const find = jest.fn<(filter: Record<string, unknown>) => FindQuery>();

jest.unstable_mockModule('../models/product.js', () => ({
  Product: { aggregate, updateOne, updateMany, find },
}));

// Load the code under test only after its dependencies are mocked.
const {
  commitHolds,
  dropHoldRecord,
  extendHolds,
  findOrphanedExpiredHolds,
  releaseHold,
  releaseHolds,
  reserveLine,
} = await import('./stock-service.js');

const NOW = new Date('2026-12-09T10:00:00.000Z');
const ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60900');
const OTHER_ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60901');
const PRODUCT_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60718');

function stockHold(order = ORDER_ID, size = 40, quantity = 2): StockHold {
  return { order, size, quantity, expiresAt: new Date(NOW.getTime() - 60_000) };
}

/** The stage of the pipeline with this operator. */
function stage(pipeline: Record<string, unknown>[], operator: string): unknown {
  return pipeline.find((step) => operator in step)?.[operator];
}

beforeEach(() => {
  aggregate.mockReset();
  aggregate.mockResolvedValue([]);
  updateOne.mockReset();
  updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
  updateMany.mockReset();
  updateMany.mockResolvedValue({ matchedCount: 1, modifiedCount: 1 });
  find.mockReset();
  find.mockReturnValue(findQuery);
  findQuery.select.mockReset();
  findQuery.select.mockReturnValue(findQuery);
  findQuery.lean.mockReset();
  findQuery.lean.mockResolvedValue([]);
});

describe('reserveLine', () => {
  it('takes the stock and records the hold in one update, only if enough is left', async () => {
    const expiresAt = new Date(NOW.getTime() + 120_000);

    const reserved = await reserveLine(
      ORDER_ID,
      { product: PRODUCT_ID, size: 40, quantity: 2 },
      expiresAt,
    );

    expect(reserved).toBe(true);
    expect(updateOne).toHaveBeenCalledWith(
      {
        // An archived product can't be reserved, even if the cart was read before archiving.
        archived: { $ne: true },
        _id: PRODUCT_ID,
        variants: { $elemMatch: { size: 40, stock: { $gte: 2 } } },
        // A retried line is never reserved twice for the same order.
        reservations: { $not: { $elemMatch: { order: ORDER_ID, size: 40 } } },
      },
      {
        $inc: { 'variants.$[v].stock': -2 },
        $push: { reservations: { order: ORDER_ID, size: 40, quantity: 2, expiresAt } },
      },
      { arrayFilters: [{ 'v.size': 40, 'v.stock': { $gte: 2 } }] },
    );
  });

  it('reports a line it could not reserve', async () => {
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0 });

    await expect(
      reserveLine(ORDER_ID, { product: PRODUCT_ID, size: 40, quantity: 2 }, NOW),
    ).resolves.toBe(false);
  });
});

describe('releasing and committing holds', () => {
  it('restores a hold’s stock only while its record is still there, removing it in the same update', async () => {
    const hold = stockHold();

    await releaseHold(PRODUCT_ID, hold);

    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(updateOne).toHaveBeenCalledWith(
      {
        _id: PRODUCT_ID,
        reservations: { $elemMatch: { order: ORDER_ID, size: 40 } },
        'variants.size': 40,
      },
      {
        $inc: { 'variants.$[v].stock': 2 },
        $pull: { reservations: { order: ORDER_ID, size: 40 } },
      },
      { arrayFilters: [{ 'v.size': 40 }] },
    );
  });

  it('only removes the record when the size was deleted from the product', async () => {
    updateOne.mockResolvedValueOnce({ matchedCount: 0, modifiedCount: 0 });

    await releaseHold(PRODUCT_ID, stockHold());

    expect(updateOne).toHaveBeenNthCalledWith(
      2,
      {
        _id: PRODUCT_ID,
        reservations: { $elemMatch: { order: ORDER_ID, size: 40 } },
        'variants.size': { $ne: 40 },
      },
      { $pull: { reservations: { order: ORDER_ID, size: 40 } } },
    );
  });

  it('releases only the order’s own holds on each product', async () => {
    findQuery.lean.mockResolvedValue([
      { _id: PRODUCT_ID, reservations: [stockHold(ORDER_ID, 40), stockHold(OTHER_ORDER_ID, 41)] },
    ]);

    await releaseHolds(ORDER_ID);

    expect(find).toHaveBeenCalledWith({ 'reservations.order': ORDER_ID });
    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(updateOne.mock.calls[0]?.[0]).toMatchObject({
      reservations: { $elemMatch: { order: ORDER_ID, size: 40 } },
    });
  });

  it('commits an order’s holds by removing the records and keeping the stock taken', async () => {
    await commitHolds(ORDER_ID);

    expect(updateMany).toHaveBeenCalledWith(
      { 'reservations.order': ORDER_ID },
      { $pull: { reservations: { order: ORDER_ID } } },
    );
  });
});

describe('findOrphanedExpiredHolds (sweeper safety net)', () => {
  it('only looks at holds that have expired', async () => {
    await findOrphanedExpiredHolds(NOW, 50, 'orders');

    const [pipeline = []] = aggregate.mock.calls[0] ?? [];
    expect(pipeline[0]).toEqual({ $match: { 'reservations.expiresAt': { $lte: NOW } } });
    expect(pipeline[1]).toEqual({ $unwind: '$reservations' });
    expect(pipeline[2]).toEqual({ $match: { 'reservations.expiresAt': { $lte: NOW } } });
  });

  it('filters out holds of orders the order pass owns before limiting the batch', async () => {
    await findOrphanedExpiredHolds(NOW, 50, 'orders');

    const [pipeline = []] = aggregate.mock.calls[0] ?? [];
    expect(stage(pipeline, '$lookup')).toEqual({
      from: 'orders',
      localField: 'reservations.order',
      foreignField: '_id',
      pipeline: [{ $project: { stockState: 1 } }],
      as: 'owner',
    });
    const operators = pipeline.map((step) => Object.keys(step)[0]);
    const ownerFilter = pipeline.findIndex(
      (step) =>
        JSON.stringify(step) ===
        JSON.stringify({ $match: { 'owner.stockState': { $nin: ['reserving', 'reserved'] } } }),
    );
    // An order with no match (missing) passes the $nin filter too.
    expect(ownerFilter).toBeGreaterThan(operators.indexOf('$lookup'));
    expect(ownerFilter).toBeLessThan(operators.indexOf('$limit'));
  });

  it('returns the oldest expired holds first, up to the limit', async () => {
    await findOrphanedExpiredHolds(NOW, 25, 'orders');

    const [pipeline = []] = aggregate.mock.calls[0] ?? [];
    const operators = pipeline.map((step) => Object.keys(step)[0]);
    expect(stage(pipeline, '$sort')).toEqual({ 'reservations.expiresAt': 1, _id: 1 });
    expect(stage(pipeline, '$limit')).toBe(25);
    expect(operators.indexOf('$sort')).toBeLessThan(operators.indexOf('$limit'));
  });

  it('returns each hold with its product and the owning order’s state, or null if missing', async () => {
    const hold = stockHold();
    aggregate.mockResolvedValue([
      { _id: PRODUCT_ID, hold, owner: [{ stockState: 'released' }] },
      { _id: PRODUCT_ID, hold: stockHold(OTHER_ORDER_ID), owner: [] },
    ]);

    await expect(findOrphanedExpiredHolds(NOW, 50, 'orders')).resolves.toEqual([
      { productId: PRODUCT_ID, hold, orderState: 'released' },
      { productId: PRODUCT_ID, hold: stockHold(OTHER_ORDER_ID), orderState: null },
    ]);
  });
});

describe('archived products and existing holds', () => {
  /** True when any filter or pipeline passed to the model mentions `archived`. */
  function mentionsArchived(calls: unknown[][]): boolean {
    return calls.some((call) => JSON.stringify(call[0]).includes('archived'));
  }

  it('never filters release, commit, extend or the sweeper by archived, so holds still finish', async () => {
    findQuery.lean.mockResolvedValue([{ _id: PRODUCT_ID, reservations: [stockHold()] }]);
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0 });

    await releaseHold(PRODUCT_ID, stockHold());
    await releaseHolds(ORDER_ID);
    await dropHoldRecord(PRODUCT_ID, stockHold());
    await commitHolds(ORDER_ID);
    await extendHolds(ORDER_ID, NOW);
    await findOrphanedExpiredHolds(NOW, 10, 'orders');

    expect(updateOne).toHaveBeenCalled();
    expect(updateMany).toHaveBeenCalled();
    expect(mentionsArchived(updateOne.mock.calls)).toBe(false);
    expect(mentionsArchived(updateMany.mock.calls)).toBe(false);
    expect(mentionsArchived(find.mock.calls)).toBe(false);
    expect(mentionsArchived(aggregate.mock.calls)).toBe(false);
  });

  it('never changes the admin revision when reserving, releasing or committing', async () => {
    await reserveLine(ORDER_ID, { product: PRODUCT_ID, size: 40, quantity: 1 }, NOW);
    await releaseHold(PRODUCT_ID, stockHold());
    await commitHolds(ORDER_ID);
    await extendHolds(ORDER_ID, NOW);

    const updates = [...updateOne.mock.calls, ...updateMany.mock.calls].map((call) =>
      JSON.stringify(call[1]),
    );
    expect(updates.length).toBeGreaterThan(0);
    for (const update of updates) {
      expect(update).not.toContain('revision');
    }
  });
});
