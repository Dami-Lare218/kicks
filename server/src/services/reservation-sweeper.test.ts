import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';

import type * as OrderService from './order-service.js';
import type { RecoveryCategory, RecoveryOutcome } from './order-service.js';
import type { StoredOrder } from './order-transitions.js';
import type * as PaymentConfig from './payment-config.js';
import type * as StockService from './stock-service.js';
import type { ExpiredHold } from './stock-service.js';

const CATEGORIES = [
  'expired-placement',
  'expired-payment',
  'committing',
  'releasing',
  'cart-reconcile',
] as const;
const BATCH_SIZE = 50;
const BACKOFF_MS = 5 * 60 * 1000;

const findRecoveryCandidates = jest.fn<typeof OrderService.findRecoveryCandidates>();
const recoverCustomerOrders = jest.fn<typeof OrderService.recoverCustomerOrders>();
const recoverOrder = jest.fn<typeof OrderService.recoverOrder>();
const getFlutterwaveConfig = jest.fn<typeof PaymentConfig.getFlutterwaveConfig>();
const dropHoldRecord = jest.fn<typeof StockService.dropHoldRecord>();
const findOrphanedExpiredHolds = jest.fn<typeof StockService.findOrphanedExpiredHolds>();
const releaseHold = jest.fn<typeof StockService.releaseHold>();

interface OrderStateQuery {
  select: jest.Mock<(fields: string) => OrderStateQuery>;
  lean: jest.Mock<() => Promise<{ _id: Types.ObjectId; stockState: string } | null>>;
}
const orderFindById = jest.fn<(id: Types.ObjectId) => OrderStateQuery>();

jest.unstable_mockModule('./order-service.js', () => ({
  findRecoveryCandidates,
  RECOVERY_BATCH_SIZE: BATCH_SIZE,
  RECOVERY_CATEGORIES: CATEGORIES,
  recoverCustomerOrders,
  recoverOrder,
}));
jest.unstable_mockModule('./payment-config.js', () => ({ getFlutterwaveConfig }));
jest.unstable_mockModule('./stock-service.js', () => ({
  dropHoldRecord,
  findOrphanedExpiredHolds,
  releaseHold,
}));
jest.unstable_mockModule('../models/order.js', () => ({
  Order: { findById: orderFindById, collection: { collectionName: 'orders' } },
}));

// Load the code under test only after its dependencies are mocked.
const { startReservationSweeper, stopReservationSweeper, sweepExpiredReservations } =
  await import('./reservation-sweeper.js');

const NOW = new Date('2026-12-09T10:00:00.000Z');
const USER_ID = '64b7f0c2a1b2c3d4e5f60001';
const PRODUCT_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60718');

/**
 * The sweeper remembers deferred orders between sweeps, in memory. Every test
 * uses fresh order IDs, so what one test defers never affects another.
 */
function orderRef(): StoredOrder {
  return { _id: new Types.ObjectId() } as StoredOrder;
}

/** The orders each category's query returns in this test, oldest first. */
function candidates(byCategory: Partial<Record<RecoveryCategory, StoredOrder[]>>): void {
  findRecoveryCandidates.mockImplementation((category) =>
    Promise.resolve(byCategory[category] ?? []),
  );
}

/** recoverOrder answers per order, `done` by default. */
function outcomes(byOrder: Map<StoredOrder, RecoveryOutcome | Error>): void {
  recoverOrder.mockImplementation((order) => {
    const outcome = byOrder.get(order) ?? 'done';
    return outcome instanceof Error ? Promise.reject(outcome) : Promise.resolve(outcome);
  });
}

function recovered(): Types.ObjectId[] {
  return recoverOrder.mock.calls.map(([order]) => order._id);
}

/** The order IDs excluded from one category's query, by call index. */
function excludedIn(callIndex: number): Types.ObjectId[] {
  return findRecoveryCandidates.mock.calls[callIndex]?.[1].excludeIds ?? [];
}

function callIndexOf(category: RecoveryCategory, sweep = 0): number {
  return (
    findRecoveryCandidates.mock.calls
      .map(([name], index) => (name === category ? index : -1))
      .filter((index) => index >= 0)[sweep] ?? -1
  );
}

function hold(orderId: Types.ObjectId, minutesAgo = 10): ExpiredHold {
  return {
    productId: PRODUCT_ID,
    hold: {
      order: orderId,
      size: 40,
      quantity: 1,
      expiresAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    },
    orderState: null,
  };
}

/** The order states the safety net reads back before acting. */
function orderStates(states: Map<string, string>): void {
  orderFindById.mockImplementation((id) => {
    const query: OrderStateQuery = { select: jest.fn(), lean: jest.fn() };
    query.select.mockReturnValue(query);
    const state = states.get(id.toString());
    query.lean.mockResolvedValue(state ? { _id: id, stockState: state } : null);
    return query;
  });
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  findRecoveryCandidates.mockReset();
  candidates({});
  recoverOrder.mockReset();
  outcomes(new Map());
  recoverCustomerOrders.mockReset();
  recoverCustomerOrders.mockResolvedValue(undefined);
  findOrphanedExpiredHolds.mockReset();
  findOrphanedExpiredHolds.mockResolvedValue([]);
  releaseHold.mockReset();
  releaseHold.mockResolvedValue(undefined);
  dropHoldRecord.mockReset();
  dropHoldRecord.mockResolvedValue(undefined);
  orderFindById.mockReset();
  orderStates(new Map());
  getFlutterwaveConfig.mockReset();
  getFlutterwaveConfig.mockReturnValue({
    secretKey: 'FLWSECK_TEST-unit',
    webhookSecretHash: 'unit-test-webhook-hash',
    apiBaseUrl: 'http://localhost:5199/v3',
    logoUrl: null,
    clientUrl: 'http://localhost:5173',
    paymentWindowMinutes: 30,
    sweepIntervalSeconds: 60,
  });
});

afterEach(() => {
  stopReservationSweeper();
});

describe('sweepExpiredReservations: work categories', () => {
  it('runs a separate query for each of the five categories, each with its own batch', async () => {
    await sweepExpiredReservations({ now: NOW });

    expect(findRecoveryCandidates.mock.calls.map(([category]) => category)).toEqual([
      ...CATEGORIES,
    ]);
    for (const [, options] of findRecoveryCandidates.mock.calls) {
      expect(options).toMatchObject({ now: NOW, limit: BATCH_SIZE });
      expect(options).not.toHaveProperty('userId');
    }
  });

  it('recovers each category’s orders in the order the query returns them (oldest first)', async () => {
    const oldest = orderRef();
    const newer = orderRef();
    const committing = orderRef();
    candidates({ 'expired-payment': [oldest, newer], committing: [committing] });

    await sweepExpiredReservations({ now: NOW });

    expect(recovered()).toEqual([oldest._id, newer._id, committing._id]);
    expect(recoverOrder).toHaveBeenCalledWith(oldest, NOW);
  });

  it('still sweeps the other categories when one category is full of orders that cannot progress', async () => {
    const stuck = Array.from({ length: 5 }, orderRef);
    const releasing = orderRef();
    const reconcile = orderRef();
    candidates({ 'expired-payment': stuck, releasing: [releasing], 'cart-reconcile': [reconcile] });
    outcomes(new Map(stuck.map((order) => [order, 'deferred' as const])));

    await sweepExpiredReservations({ now: NOW });

    expect(recovered()).toEqual(expect.arrayContaining([releasing._id, reconcile._id]));
  });

  it('goes on with the next categories when one category’s query fails', async () => {
    const releasing = orderRef();
    findRecoveryCandidates.mockImplementation((category) =>
      category === 'expired-placement'
        ? Promise.reject(new Error('query failed'))
        : Promise.resolve(category === 'releasing' ? [releasing] : []),
    );

    await sweepExpiredReservations({ now: NOW });

    expect(recovered()).toEqual([releasing._id]);
    expect(findOrphanedExpiredHolds).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('expired-placement'));
  });

  it('recovers only one customer’s orders, through every category, without the backoff or safety net', async () => {
    await sweepExpiredReservations({ now: NOW, userId: USER_ID });

    expect(recoverCustomerOrders).toHaveBeenCalledWith(USER_ID, NOW);
    expect(findRecoveryCandidates).not.toHaveBeenCalled();
    expect(findOrphanedExpiredHolds).not.toHaveBeenCalled();
  });
});

describe('sweepExpiredReservations: backoff for orders that cannot progress', () => {
  it('skips a deferred order on the next sweep, so the orders behind it get their turn', async () => {
    const stuck = orderRef();
    candidates({ 'expired-payment': [stuck] });
    outcomes(new Map([[stuck, 'deferred' as const]]));

    await sweepExpiredReservations({ now: NOW });
    await sweepExpiredReservations({ now: new Date(NOW.getTime() + 60_000) });

    const nextSweep = excludedIn(callIndexOf('expired-payment', 1));
    expect(nextSweep).toContainEqual(stuck._id);
  });

  it('applies the backoff to every category query', async () => {
    const stuck = orderRef();
    candidates({ releasing: [stuck] });
    outcomes(new Map([[stuck, 'deferred' as const]]));

    await sweepExpiredReservations({ now: NOW });
    await sweepExpiredReservations({ now: new Date(NOW.getTime() + 60_000) });

    for (const category of CATEGORIES) {
      expect(excludedIn(callIndexOf(category, 1))).toContainEqual(stuck._id);
    }
  });

  it('retries a deferred order once its 5-minute backoff has passed', async () => {
    const stuck = orderRef();
    candidates({ 'expired-payment': [stuck] });
    outcomes(new Map([[stuck, 'deferred' as const]]));

    await sweepExpiredReservations({ now: NOW });
    await sweepExpiredReservations({ now: new Date(NOW.getTime() + BACKOFF_MS) });

    expect(excludedIn(callIndexOf('expired-payment', 1))).not.toContainEqual(stuck._id);
  });

  it('backs off an order whose recovery threw, logs it, and goes on with the next order', async () => {
    const broken = orderRef();
    const next = orderRef();
    candidates({ committing: [broken, next] });
    outcomes(new Map([[broken, new Error('write failed')]]));

    await sweepExpiredReservations({ now: NOW });
    await sweepExpiredReservations({ now: new Date(NOW.getTime() + 60_000) });

    expect(recovered().slice(0, 2)).toEqual([broken._id, next._id]);
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining(`recovery failed for order ${broken._id.toString()}`),
    );
    expect(excludedIn(callIndexOf('committing', 1))).toContainEqual(broken._id);
  });

  it('never backs off an order that was recovered', async () => {
    const order = orderRef();
    candidates({ 'expired-payment': [order] });

    await sweepExpiredReservations({ now: NOW });
    await sweepExpiredReservations({ now: new Date(NOW.getTime() + 60_000) });

    expect(excludedIn(callIndexOf('expired-payment', 1))).not.toContainEqual(order._id);
  });
});

describe('sweepExpiredReservations: payment provider failure streak', () => {
  it('stops the expired-payment category after 3 deferrals in a row', async () => {
    const stuck = Array.from({ length: 5 }, orderRef);
    candidates({ 'expired-payment': stuck });
    outcomes(new Map(stuck.map((order) => [order, 'deferred' as const])));

    await sweepExpiredReservations({ now: NOW });

    expect(recovered()).toEqual(stuck.slice(0, 3).map((order) => order._id));
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('payment provider unavailable'),
    );
  });

  it('starts the count again after an order that was recovered', async () => {
    const orders = Array.from({ length: 7 }, orderRef);
    // The third and the seventh would be recovered; all the others are deferred.
    const deferred = orders.filter((_, index) => index !== 2 && index !== 6);
    candidates({ 'expired-payment': orders });
    outcomes(new Map(deferred.map((order) => [order, 'deferred' as const])));

    await sweepExpiredReservations({ now: NOW });

    // deferred, deferred, done, then three more deferrals: the seventh waits.
    expect(recovered()).toEqual(orders.slice(0, 6).map((order) => order._id));
  });

  it('does not stop other categories after repeated deferrals', async () => {
    const stuck = Array.from({ length: 4 }, orderRef);
    candidates({ committing: stuck });
    outcomes(new Map(stuck.map((order) => [order, 'deferred' as const])));

    await sweepExpiredReservations({ now: NOW });

    expect(recovered()).toHaveLength(4);
  });
});

describe('sweepExpiredReservations: product-hold safety net', () => {
  it('asks only for orphaned expired holds, one batch, using the orders collection', async () => {
    await sweepExpiredReservations({ now: NOW });

    expect(findOrphanedExpiredHolds).toHaveBeenCalledWith(NOW, BATCH_SIZE, 'orders');
  });

  it('releases the stock of holds whose order was released or no longer exists', async () => {
    const released = new Types.ObjectId();
    const missing = new Types.ObjectId();
    findOrphanedExpiredHolds.mockResolvedValue([hold(released), hold(missing)]);
    orderStates(new Map([[released.toString(), 'released']]));

    await sweepExpiredReservations({ now: NOW });

    expect(releaseHold).toHaveBeenCalledWith(PRODUCT_ID, hold(released).hold);
    expect(releaseHold).toHaveBeenCalledWith(PRODUCT_ID, hold(missing).hold);
    expect(dropHoldRecord).not.toHaveBeenCalled();
  });

  it('drops the record of a sold order’s hold without giving its stock back', async () => {
    const sold = new Types.ObjectId();
    const committing = new Types.ObjectId();
    findOrphanedExpiredHolds.mockResolvedValue([hold(sold), hold(committing)]);
    orderStates(
      new Map([
        [sold.toString(), 'committed'],
        [committing.toString(), 'committing'],
      ]),
    );

    await sweepExpiredReservations({ now: NOW });

    expect(dropHoldRecord).toHaveBeenCalledTimes(2);
    expect(releaseHold).not.toHaveBeenCalled();
  });

  it('leaves a hold alone if its order is back in the order pass when read again', async () => {
    const reserving = new Types.ObjectId();
    const reserved = new Types.ObjectId();
    findOrphanedExpiredHolds.mockResolvedValue([hold(reserving), hold(reserved)]);
    orderStates(
      new Map([
        [reserving.toString(), 'reserving'],
        [reserved.toString(), 'reserved'],
      ]),
    );

    await sweepExpiredReservations({ now: NOW });

    expect(releaseHold).not.toHaveBeenCalled();
    expect(dropHoldRecord).not.toHaveBeenCalled();
  });

  it('logs a safety-net failure without failing the sweep', async () => {
    findOrphanedExpiredHolds.mockRejectedValue(new Error('aggregation failed'));

    await expect(sweepExpiredReservations({ now: NOW })).resolves.toBeUndefined();
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('product hold sweep'));
  });
});

describe('startReservationSweeper', () => {
  it('schedules one sweep timer at the configured interval, however often it is started', () => {
    const setIntervalSpy = jest.spyOn(globalThis, 'setInterval');

    startReservationSweeper();
    startReservationSweeper();

    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);
  });
});
