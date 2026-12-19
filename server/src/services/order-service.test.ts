import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mongo, Types } from 'mongoose';

import {
  MAX_ORDER_LIST,
  type Cart,
  type CartItem,
  type PaymentMethod,
  type PlaceOrderInput,
  type PublicUser,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import type * as CartService from './cart-service.js';
import type * as FlutterwaveClient from './flutterwave-client.js';
import type { VerifiedTransaction } from './flutterwave-client.js';
import type * as Transitions from './order-transitions.js';
import type { PaymentResolution, StoredOrder } from './order-transitions.js';
import type * as PaymentConfig from './payment-config.js';
import type * as StockService from './stock-service.js';

// ---------------------------------------------------------------------------
// An in-memory stand-in for the orders collection. The transition mocks apply
// the same guards as the real conditional updates (order-transitions.test.ts
// checks those filters), so each test can assert the order's final state.
// ---------------------------------------------------------------------------

const store = new Map<string, StoredOrder>();

function save(order: StoredOrder): StoredOrder {
  store.set(order._id.toString(), order);
  return order;
}

function current(orderId: Types.ObjectId): StoredOrder | undefined {
  return store.get(orderId.toString());
}

interface Query<T> {
  select: jest.Mock<(fields: string) => Query<T>>;
  sort: jest.Mock<(order: Record<string, number>) => Query<T>>;
  limit: jest.Mock<(count: number) => Query<T>>;
  lean: jest.Mock<() => Promise<T>>;
}

function queryOf<T>(result: () => T): Query<T> {
  const query: Query<T> = {
    select: jest.fn(),
    sort: jest.fn(),
    limit: jest.fn(),
    lean: jest.fn(() => Promise.resolve(result())),
  };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  return query;
}

type Filter = Record<string, unknown>;

/** The single stored order a `findOne` filter matches (by reference, id, owner, key, placed). */
function matchOne(filter: Filter): StoredOrder | null {
  for (const order of store.values()) {
    if ('payment.txRef' in filter && order.payment?.txRef !== filter['payment.txRef']) continue;
    if ('_id' in filter && !order._id.equals(filter._id as Types.ObjectId)) continue;
    if ('user' in filter && !order.user.equals(filter.user as Types.ObjectId)) continue;
    if ('checkoutKey' in filter && order.checkoutKey !== filter.checkoutKey) continue;
    if ('placedAt' in filter && order.placedAt === null) continue;
    return order;
  }
  return null;
}

const orderFindById = jest.fn<(id: Types.ObjectId) => Query<StoredOrder | null>>();
const orderFindOne = jest.fn<(filter: Filter) => Query<StoredOrder | null>>();
const orderFind = jest.fn<(filter: Filter) => Query<StoredOrder[]>>();
const orderCreate = jest.fn<(doc: Filter) => Promise<{ _id: Types.ObjectId }>>();
const orderUpdateOne = jest.fn<(filter: Filter, update: Filter) => Promise<unknown>>();

const acquireCheckoutLease = jest.fn<typeof CartService.acquireCheckoutLease>();
const finishCartReconcileForUser = jest.fn<typeof CartService.finishCartReconcile>();
const getCart = jest.fn<typeof CartService.getCart>();
const holdCartLines = jest.fn<typeof CartService.holdCartLines>();
const releaseCartHolds = jest.fn<typeof CartService.releaseCartHolds>();
const releaseCheckoutLease = jest.fn<typeof CartService.releaseCheckoutLease>();

const createPaymentLink = jest.fn<typeof FlutterwaveClient.createPaymentLink>();
const disablePaymentLink = jest.fn<typeof FlutterwaveClient.disablePaymentLink>();
const verifyTransactionById = jest.fn<typeof FlutterwaveClient.verifyTransactionById>();
const verifyTransactionByReference =
  jest.fn<typeof FlutterwaveClient.verifyTransactionByReference>();

const abortPlacement = jest.fn<typeof Transitions.abortPlacement>();
const cancelMismatchedPayment = jest.fn<typeof Transitions.cancelMismatchedPayment>();
const cancelUnstartedPayment = jest.fn<typeof Transitions.cancelUnstartedPayment>();
const claimExpiredPlacement = jest.fn<typeof Transitions.claimExpiredPlacement>();
const completeCodPlacement = jest.fn<typeof Transitions.completeCodPlacement>();
const completeOnlinePlacement = jest.fn<typeof Transitions.completeOnlinePlacement>();
const expireUnpaidOrder = jest.fn<typeof Transitions.expireUnpaidOrder>();
const extendPaymentWindow = jest.fn<typeof Transitions.extendPaymentWindow>();
const flagPaymentForRefund = jest.fn<typeof Transitions.flagPaymentForRefund>();
const markCommitted = jest.fn<typeof Transitions.markCommitted>();
const markPaid = jest.fn<typeof Transitions.markPaid>();
const markPaymentFailed = jest.fn<typeof Transitions.markPaymentFailed>();
const markReleased = jest.fn<typeof Transitions.markReleased>();

const getFlutterwaveConfig = jest.fn<typeof PaymentConfig.getFlutterwaveConfig>();

const commitHolds = jest.fn<typeof StockService.commitHolds>();
const extendHolds = jest.fn<typeof StockService.extendHolds>();
const releaseHolds = jest.fn<typeof StockService.releaseHolds>();
const reserveLine = jest.fn<typeof StockService.reserveLine>();

jest.unstable_mockModule('../models/order.js', () => ({
  Order: {
    findById: orderFindById,
    findOne: orderFindOne,
    find: orderFind,
    create: orderCreate,
    updateOne: orderUpdateOne,
  },
}));
jest.unstable_mockModule('./cart-service.js', () => ({
  acquireCheckoutLease,
  finishCartReconcile: finishCartReconcileForUser,
  getCart,
  holdCartLines,
  releaseCartHolds,
  releaseCheckoutLease,
}));
jest.unstable_mockModule('./flutterwave-client.js', () => ({
  createPaymentLink,
  disablePaymentLink,
  verifyTransactionById,
  verifyTransactionByReference,
}));
jest.unstable_mockModule('./order-transitions.js', () => ({
  abortPlacement,
  cancelMismatchedPayment,
  cancelUnstartedPayment,
  claimExpiredPlacement,
  completeCodPlacement,
  completeOnlinePlacement,
  expireUnpaidOrder,
  extendPaymentWindow,
  flagPaymentForRefund,
  markCommitted,
  markPaid,
  markPaymentFailed,
  markReleased,
}));
jest.unstable_mockModule('./payment-config.js', () => ({ getFlutterwaveConfig }));
jest.unstable_mockModule('./stock-service.js', () => ({
  commitHolds,
  extendHolds,
  releaseHolds,
  reserveLine,
}));

// Load the code under test only after its dependencies are mocked.
const {
  confirmFlutterwavePayment,
  findRecoveryCandidates,
  getOrderForUser,
  listOrdersForUser,
  placeOrder,
  RECOVERY_BATCH_SIZE,
  recoverCustomerOrders,
  recoverOrder,
  verifyOrderPayment,
} = await import('./order-service.js');

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const USER_ID = '64b7f0c2a1b2c3d4e5f60001';
const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';
const ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60900');
const NEW_ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60950');
const TX_REF = `KICKS-${ORDER_ID.toString()}`;
const TRANSACTION_ID = '4815162';
/** ₦85,000 in kobo. */
const TOTAL = 8_500_000;
const NOW = new Date('2026-12-09T10:00:00.000Z');
const MINUTE = 60_000;
const CHECKOUT_KEY = '0b9f4c3e-6a7d-4f1e-9c2b-1a2b3c4d5e6f';
const CHECKOUT_LINK = 'https://checkout.flutterwave.test/pay/abc123';

const CUSTOMER: PublicUser = {
  id: USER_ID,
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};

/** A placed Flutterwave order whose payment window has just passed. */
function storedOrder(overrides: Partial<StoredOrder> = {}): StoredOrder {
  const id = overrides._id ?? ORDER_ID;
  return {
    _id: id,
    user: new Types.ObjectId(USER_ID),
    checkoutKey: 'an-earlier-checkout',
    items: [
      {
        product: new Types.ObjectId(PRODUCT_ID),
        name: 'Stride Runner 2',
        slug: 'stride-runner-2',
        size: 40,
        quantity: 1,
        unitPrice: TOTAL,
        lineTotal: TOTAL,
      },
    ],
    shippingAddress: {
      fullName: 'Ada Obi',
      phone: '08031234567',
      addressLine1: '12 Allen Avenue',
      city: 'Ikeja',
      state: 'Lagos',
    },
    subtotal: TOTAL,
    deliveryFee: 0,
    total: TOTAL,
    currency: 'NGN',
    paymentMethod: 'flutterwave',
    paymentStatus: 'pending',
    status: 'pending',
    payment: { txRef: `KICKS-${id.toString()}`, transactionId: null, checkoutLink: CHECKOUT_LINK },
    stockState: 'reserved',
    cartState: 'none',
    reservationExpiresAt: new Date(NOW.getTime() - MINUTE),
    placedAt: new Date(NOW.getTime() - 31 * MINUTE),
    createdAt: new Date(NOW.getTime() - 31 * MINUTE),
    updatedAt: new Date(NOW.getTime() - 31 * MINUTE),
    ...overrides,
  };
}

/** Flutterwave's verify response for this order: ₦85,000, successful. */
function transaction(overrides: Partial<VerifiedTransaction> = {}): VerifiedTransaction {
  return {
    id: TRANSACTION_ID,
    txRef: TX_REF,
    status: 'successful',
    amount: 85_000,
    currency: 'NGN',
    ...overrides,
  };
}

function cartItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productId: PRODUCT_ID,
    size: 40,
    quantity: 1,
    product: { name: 'Stride Runner 2', slug: 'stride-runner-2' },
    unitPrice: TOTAL,
    lineTotal: TOTAL,
    status: 'available',
    canIncrease: true,
    lowStock: false,
    heldQuantity: 0,
    heldOrderId: null,
    ...overrides,
  };
}

function cart(...items: CartItem[]): Cart {
  const lines = items.length > 0 ? items : [cartItem()];
  return {
    items: lines,
    itemCount: lines.reduce((sum, item) => sum + item.quantity, 0),
    subtotal: lines.reduce((sum, item) => sum + item.lineTotal, 0),
    hasIssues: lines.some((item) => item.status !== 'available'),
  };
}

function placeInput(paymentMethod: PaymentMethod): PlaceOrderInput {
  return {
    checkoutKey: CHECKOUT_KEY,
    shippingAddress: {
      fullName: 'Ada Obi',
      phone: '08031234567',
      addressLine1: '12 Allen Avenue',
      city: 'Ikeja',
      state: 'Lagos',
    },
    paymentMethod,
  };
}

function duplicateKeyError(): mongo.MongoServerError {
  return new mongo.MongoServerError({ message: 'E11000 duplicate key error', code: 11000 });
}

/** Expects the call to reject with an HttpError matching these fields. */
async function expectHttpError(
  promise: Promise<unknown>,
  expected: { status: number; message?: string; orderId?: string },
): Promise<void> {
  let error: unknown = null;
  try {
    await promise;
  } catch (reason) {
    error = reason;
  }
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject(expected);
}

/** The safeguard: the order was never paid, committed or sent towards fulfilment. */
function expectNeverPaidOrFulfilled(orderId: Types.ObjectId): void {
  const order = current(orderId);
  expect(order?.paymentStatus).not.toBe('paid');
  expect(order?.status).toBe('cancelled');
  expect(['committing', 'committed']).not.toContain(order?.stockState);
  expect(commitHolds).not.toHaveBeenCalled();
  expect(finishCartReconcileForUser).not.toHaveBeenCalled();
}

/** Earlier online orders found when a new checkout starts. */
function earlierPendingOrders(...orders: StoredOrder[]): void {
  orderFind.mockImplementation((filter) =>
    queryOf(() =>
      filter.paymentMethod === 'flutterwave' ? orders.map((o) => current(o._id) ?? o) : [],
    ),
  );
}

// ---------------------------------------------------------------------------
// Default mock behaviour
// ---------------------------------------------------------------------------

/** Applies a change only when the stored order passes the guard, as a conditional update does. */
function guarded(
  orderId: Types.ObjectId,
  guard: (order: StoredOrder) => boolean,
  change: (order: StoredOrder) => StoredOrder,
): Promise<StoredOrder | null> {
  const order = current(orderId);
  if (!order || !guard(order)) {
    return Promise.resolve(null);
  }
  return Promise.resolve(save(change(order)));
}

const heldAndPending = (order: StoredOrder): boolean =>
  order.stockState === 'reserved' && order.paymentStatus === 'pending';

function cancelled(order: StoredOrder): StoredOrder {
  return { ...order, stockState: 'releasing', status: 'cancelled', paymentStatus: 'failed' };
}

function withPayment(
  order: StoredOrder,
  transactionId: string,
  verifiedAt: Date,
  resolution?: PaymentResolution,
): StoredOrder['payment'] {
  return { ...order.payment, transactionId, verifiedAt, ...(resolution ? { resolution } : {}) };
}

beforeEach(() => {
  store.clear();
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);

  orderFindById.mockReset();
  orderFindById.mockImplementation((id) => queryOf(() => current(id) ?? null));
  orderFindOne.mockReset();
  orderFindOne.mockImplementation((filter) => queryOf(() => matchOne(filter)));
  orderFind.mockReset();
  orderFind.mockImplementation(() => queryOf((): StoredOrder[] => []));
  orderCreate.mockReset();
  orderCreate.mockImplementation((doc) => {
    save(
      storedOrder({
        _id: NEW_ORDER_ID,
        checkoutKey: doc.checkoutKey as string,
        paymentMethod: doc.paymentMethod as PaymentMethod,
        total: doc.total as number,
        stockState: 'reserving',
        payment: null,
        placedAt: null,
        reservationExpiresAt: doc.reservationExpiresAt as Date,
      }),
    );
    return Promise.resolve({ _id: NEW_ORDER_ID });
  });
  orderUpdateOne.mockReset();
  orderUpdateOne.mockResolvedValue({});

  acquireCheckoutLease.mockReset();
  acquireCheckoutLease.mockImplementation((_user, now) =>
    Promise.resolve(new Date(now.getTime() + 30_000)),
  );
  releaseCheckoutLease.mockReset();
  releaseCheckoutLease.mockResolvedValue(undefined);
  finishCartReconcileForUser.mockReset();
  finishCartReconcileForUser.mockImplementation(async (_user, orderId) => {
    await guarded(
      orderId,
      (o) => o.cartState === 'pending',
      (o) => ({ ...o, cartState: 'reconciled' }),
    );
  });
  getCart.mockReset();
  getCart.mockResolvedValue(cart());
  holdCartLines.mockReset();
  holdCartLines.mockResolvedValue(true);
  releaseCartHolds.mockReset();
  releaseCartHolds.mockResolvedValue(undefined);

  createPaymentLink.mockReset();
  createPaymentLink.mockResolvedValue(CHECKOUT_LINK);
  disablePaymentLink.mockReset();
  disablePaymentLink.mockResolvedValue(undefined);
  verifyTransactionById.mockReset();
  verifyTransactionById.mockResolvedValue(null);
  verifyTransactionByReference.mockReset();
  verifyTransactionByReference.mockResolvedValue(null);

  markPaid.mockReset();
  markPaid.mockImplementation((id, transactionId, now) =>
    guarded(id, heldAndPending, (o) => ({
      ...o,
      stockState: 'committing',
      paymentStatus: 'paid',
      status: 'paid',
      cartState: 'pending',
      payment: withPayment(o, transactionId, now),
    })),
  );
  markPaymentFailed.mockReset();
  markPaymentFailed.mockImplementation((id) => guarded(id, heldAndPending, cancelled));
  cancelMismatchedPayment.mockReset();
  cancelMismatchedPayment.mockImplementation((id, transactionId, now, resolution) =>
    guarded(id, heldAndPending, (o) => ({
      ...cancelled(o),
      paymentStatus: 'refund_pending',
      payment: withPayment(o, transactionId, now, resolution),
    })),
  );
  flagPaymentForRefund.mockReset();
  flagPaymentForRefund.mockImplementation((id, transactionId, now, resolution) =>
    guarded(
      id,
      (o) =>
        (o.stockState === 'releasing' || o.stockState === 'released') &&
        (o.paymentStatus === 'pending' || o.paymentStatus === 'failed') &&
        !o.payment?.transactionId,
      (o) => ({
        ...o,
        paymentStatus: 'refund_pending',
        payment: withPayment(o, transactionId, now, resolution),
      }),
    ),
  );
  expireUnpaidOrder.mockReset();
  expireUnpaidOrder.mockImplementation((id, now) =>
    guarded(id, (o) => heldAndPending(o) && o.reservationExpiresAt <= now, cancelled),
  );
  extendPaymentWindow.mockReset();
  extendPaymentWindow.mockImplementation((id, readExpiresAt, newExpiresAt) =>
    guarded(
      id,
      (o) => heldAndPending(o) && o.reservationExpiresAt.getTime() === readExpiresAt.getTime(),
      (o) => ({ ...o, reservationExpiresAt: newExpiresAt }),
    ),
  );
  claimExpiredPlacement.mockReset();
  claimExpiredPlacement.mockImplementation((id, now) =>
    guarded(id, (o) => o.stockState === 'reserving' && o.reservationExpiresAt <= now, cancelled),
  );
  abortPlacement.mockReset();
  abortPlacement.mockImplementation((id) =>
    guarded(id, (o) => o.stockState === 'reserving', cancelled),
  );
  cancelUnstartedPayment.mockReset();
  cancelUnstartedPayment.mockImplementation((id) => guarded(id, heldAndPending, cancelled));
  completeCodPlacement.mockReset();
  completeCodPlacement.mockImplementation((id, now) =>
    guarded(
      id,
      (o) => o.stockState === 'reserving',
      (o) => ({ ...o, stockState: 'committing', cartState: 'pending', placedAt: now }),
    ),
  );
  completeOnlinePlacement.mockReset();
  completeOnlinePlacement.mockImplementation((id, now, txRef, expiresAt) =>
    guarded(
      id,
      (o) => o.stockState === 'reserving',
      (o) => ({
        ...o,
        stockState: 'reserved',
        placedAt: now,
        payment: { txRef },
        reservationExpiresAt: expiresAt,
      }),
    ),
  );
  markCommitted.mockReset();
  markCommitted.mockImplementation((id) =>
    guarded(
      id,
      (o) => o.stockState === 'committing',
      (o) => ({ ...o, stockState: 'committed' }),
    ),
  );
  markReleased.mockReset();
  markReleased.mockImplementation((id) =>
    guarded(
      id,
      (o) => o.stockState === 'releasing',
      (o) => ({ ...o, stockState: 'released' }),
    ),
  );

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

  commitHolds.mockReset();
  commitHolds.mockResolvedValue(undefined);
  extendHolds.mockReset();
  extendHolds.mockResolvedValue(undefined);
  releaseHolds.mockReset();
  releaseHolds.mockResolvedValue(undefined);
  reserveLine.mockReset();
  reserveLine.mockResolvedValue(true);
});

// ---------------------------------------------------------------------------
// Payment confirmation (the webhook path)
// ---------------------------------------------------------------------------

describe('confirmFlutterwavePayment: valid payments', () => {
  it('re-verifies by transaction ID, marks the order paid, commits its stock and updates the cart', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction());

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(verifyTransactionById).toHaveBeenCalledWith(TRANSACTION_ID);
    expect(orderFindOne).toHaveBeenCalledWith({ 'payment.txRef': TX_REF });
    expect(markPaid).toHaveBeenCalledWith(ORDER_ID, TRANSACTION_ID, expect.any(Date));
    expect(commitHolds).toHaveBeenCalledWith(ORDER_ID);
    expect(finishCartReconcileForUser).toHaveBeenCalledWith(USER_ID, ORDER_ID);
    expect(result).toMatchObject({
      paymentStatus: 'paid',
      status: 'paid',
      stockState: 'committed',
      cartState: 'reconciled',
    });
  });

  it('accepts a payment above the total', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 90_000 }));

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(result?.paymentStatus).toBe('paid');
  });

  it('changes nothing when the same payment is confirmed again', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction());

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });
    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(commitHolds).toHaveBeenCalledTimes(1);
    expect(flagPaymentForRefund).not.toHaveBeenCalled();
    expect(current(ORDER_ID)?.paymentStatus).toBe('paid');
  });

  it('never pays an order with a transaction already recorded on another order', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction());
    markPaid.mockRejectedValueOnce(duplicateKeyError());

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(result?.paymentStatus).toBe('pending');
    expect(commitHolds).not.toHaveBeenCalled();
  });

  it('returns null when no order has the verified reference', async () => {
    verifyTransactionById.mockResolvedValue(transaction({ txRef: 'KICKS-unknown' }));

    await expect(confirmFlutterwavePayment({ transactionId: TRANSACTION_ID })).resolves.toBeNull();
  });

  it('passes on a Flutterwave outage, so the webhook can answer 502 and be retried', async () => {
    save(storedOrder());
    verifyTransactionById.mockRejectedValue(new HttpError(502, 'Provider unavailable'));

    await expectHttpError(confirmFlutterwavePayment({ transactionId: TRANSACTION_ID }), {
      status: 502,
    });
    expect(current(ORDER_ID)).toMatchObject({ stockState: 'reserved', paymentStatus: 'pending' });
  });
});

describe('confirmFlutterwavePayment: payments that are not successful', () => {
  it('cancels the order and releases its stock exactly once for a failed payment, leaving the cart', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ status: 'failed' }));

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(markPaymentFailed).toHaveBeenCalledWith(ORDER_ID);
    expect(releaseHolds).toHaveBeenCalledTimes(1);
    expect(releaseCartHolds).toHaveBeenCalledWith(USER_ID, ORDER_ID);
    expect(finishCartReconcileForUser).not.toHaveBeenCalled();
    expect(disablePaymentLink).toHaveBeenCalledWith(CHECKOUT_LINK);
    expect(result).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'failed',
      stockState: 'released',
    });
  });

  it('leaves a payment Flutterwave still reports as pending for later', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ status: 'pending' }));

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(result).toMatchObject({ stockState: 'reserved', paymentStatus: 'pending' });
    expect(releaseHolds).not.toHaveBeenCalled();
  });

  it('cancels when no transaction exists and the redirect said the customer cancelled', async () => {
    save(storedOrder());

    const result = await confirmFlutterwavePayment({ txRef: TX_REF, redirectStatus: 'cancelled' });

    expect(result?.status).toBe('cancelled');
  });

  it('never cancels on the redirect alone when no transaction exists and no cancellation was reported', async () => {
    save(storedOrder());

    const result = await confirmFlutterwavePayment({ txRef: TX_REF, redirectStatus: 'successful' });

    expect(result).toMatchObject({ stockState: 'reserved', paymentStatus: 'pending' });
    expect(markPaid).not.toHaveBeenCalled();
  });

  it('ignores a transaction for another reference and verifies this order’s own reference', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ txRef: 'KICKS-another-order' }));
    verifyTransactionByReference.mockResolvedValue(transaction({ status: 'pending' }));

    const result = await confirmFlutterwavePayment({
      transactionId: TRANSACTION_ID,
      txRef: TX_REF,
    });

    expect(verifyTransactionByReference).toHaveBeenCalledWith(TX_REF);
    expect(markPaid).not.toHaveBeenCalled();
    expect(result?.paymentStatus).toBe('pending');
  });
});

// ---------------------------------------------------------------------------
// A3: successful payments for the wrong amount or currency
// ---------------------------------------------------------------------------

describe('confirmFlutterwavePayment: amount or currency mismatch (T14)', () => {
  it('cancels an underpaid order, releases its stock and flags the payment for a refund', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(cancelMismatchedPayment).toHaveBeenCalledWith(
      ORDER_ID,
      TRANSACTION_ID,
      expect.any(Date),
      {
        reason: 'amount-mismatch',
        flaggedAt: expect.any(Date),
        receivedAmountKobo: 5_000_000,
        receivedCurrency: 'NGN',
        expectedAmountKobo: TOTAL,
      },
    );
    expect(markPaid).not.toHaveBeenCalled();
    expect(releaseHolds).toHaveBeenCalledWith(ORDER_ID);
    expect(releaseCartHolds).toHaveBeenCalledWith(USER_ID, ORDER_ID);
    expect(disablePaymentLink).toHaveBeenCalledWith(CHECKOUT_LINK);
    expect(result).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      stockState: 'released',
      payment: { transactionId: TRANSACTION_ID, resolution: { reason: 'amount-mismatch' } },
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('treats one kobo short of the total as underpaid', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 84_999.99 }));

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(current(ORDER_ID)?.payment?.resolution).toMatchObject({
      reason: 'amount-mismatch',
      receivedAmountKobo: 8_499_999,
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('flags a payment in another currency, even for a larger amount', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 100_000, currency: 'USD' }));

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(current(ORDER_ID)?.payment?.resolution).toMatchObject({
      reason: 'currency-mismatch',
      receivedCurrency: 'USD',
      expectedAmountKobo: TOTAL,
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('changes nothing when the same mismatched payment is delivered again', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });
    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(releaseHolds).toHaveBeenCalledTimes(1);
    expect(flagPaymentForRefund).not.toHaveBeenCalled();
    expect(current(ORDER_ID)?.paymentStatus).toBe('refund_pending');
  });

  it('when T14 loses to the same transaction already recorded, changes nothing', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));
    cancelMismatchedPayment.mockImplementationOnce((id) => {
      const order = current(id);
      if (order) {
        save({
          ...cancelled(order),
          paymentStatus: 'refund_pending',
          payment: { ...order.payment, transactionId: TRANSACTION_ID },
        });
      }
      return Promise.resolve(null);
    });

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(flagPaymentForRefund).not.toHaveBeenCalled();
    expect(releaseHolds).not.toHaveBeenCalled();
  });

  it('when T14 loses because the order was cancelled meanwhile, flags it with T10 and keeps it cancelled', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ currency: 'USD' }));
    cancelMismatchedPayment.mockImplementationOnce((id) => {
      const order = current(id);
      if (order) {
        save({ ...cancelled(order), stockState: 'released' });
      }
      return Promise.resolve(null);
    });

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(flagPaymentForRefund).toHaveBeenCalledWith(
      ORDER_ID,
      TRANSACTION_ID,
      expect.any(Date),
      expect.objectContaining({ reason: 'currency-mismatch', receivedCurrency: 'USD' }),
    );
    expect(result).toMatchObject({
      status: 'cancelled',
      stockState: 'released',
      paymentStatus: 'refund_pending',
    });
    expect(releaseHolds).not.toHaveBeenCalled();
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('when T14 loses to another valid payment, leaves the paid order alone for manual review', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));
    cancelMismatchedPayment.mockImplementationOnce((id) => {
      const order = current(id);
      if (order) {
        save({
          ...order,
          stockState: 'committed',
          paymentStatus: 'paid',
          status: 'paid',
          payment: { ...order.payment, transactionId: 'another-transaction' },
        });
      }
      return Promise.resolve(null);
    });

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(flagPaymentForRefund).not.toHaveBeenCalled();
    expect(releaseHolds).not.toHaveBeenCalled();
    expect(result?.payment?.transactionId).toBe('another-transaction');
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('needs manual review'));
  });

  it('does not flag or release when the transaction is already recorded on another order', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));
    cancelMismatchedPayment.mockRejectedValueOnce(duplicateKeyError());

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(releaseHolds).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stockState: 'reserved', paymentStatus: 'pending' });
  });

  it('passes on any other database failure', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));
    cancelMismatchedPayment.mockRejectedValueOnce(new Error('write failed'));

    await expect(confirmFlutterwavePayment({ transactionId: TRANSACTION_ID })).rejects.toThrow(
      'write failed',
    );
  });
});

describe('confirmFlutterwavePayment: late payments (T10)', () => {
  it('flags a valid payment for an order already released and never revives the order', async () => {
    save(storedOrder({ stockState: 'released', status: 'cancelled', paymentStatus: 'failed' }));
    verifyTransactionById.mockResolvedValue(transaction());

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(flagPaymentForRefund).toHaveBeenCalledWith(
      ORDER_ID,
      TRANSACTION_ID,
      expect.any(Date),
      expect.objectContaining({ reason: 'late-payment', receivedAmountKobo: TOTAL }),
    );
    expect(result).toMatchObject({
      status: 'cancelled',
      stockState: 'released',
      paymentStatus: 'refund_pending',
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('flags a late payment once, however often it is delivered', async () => {
    save(storedOrder({ stockState: 'released', status: 'cancelled', paymentStatus: 'failed' }));
    verifyTransactionById.mockResolvedValue(transaction());

    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });
    await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(flagPaymentForRefund).toHaveBeenCalledTimes(1);
  });

  it('returns the order unchanged when the late transaction is recorded on another order', async () => {
    save(storedOrder({ stockState: 'released', status: 'cancelled', paymentStatus: 'failed' }));
    verifyTransactionById.mockResolvedValue(transaction());
    flagPaymentForRefund.mockRejectedValueOnce(duplicateKeyError());

    const result = await confirmFlutterwavePayment({ transactionId: TRANSACTION_ID });

    expect(result?.paymentStatus).toBe('failed');
  });
});

// ---------------------------------------------------------------------------
// The customer's return
// ---------------------------------------------------------------------------

describe('verifyOrderPayment (customer return)', () => {
  it('verifies the payment with Flutterwave and shows a paid order', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction());

    const view = await verifyOrderPayment(USER_ID, ORDER_ID.toString(), {
      transactionId: TRANSACTION_ID,
      redirectStatus: 'successful',
    });

    expect(view).toMatchObject({ paymentStatus: 'paid', status: 'paid', paymentIssue: null });
  });

  it('shows a mismatched payment as cancelled and waiting for a refund, never paid', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));

    const view = await verifyOrderPayment(USER_ID, ORDER_ID.toString(), {
      transactionId: TRANSACTION_ID,
      redirectStatus: 'successful',
    });

    expect(view).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      paymentIssue: 'amount-mismatch',
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('never exposes the transaction ID, the checkout link or the audit amounts', async () => {
    save(storedOrder());
    verifyTransactionById.mockResolvedValue(transaction({ amount: 50_000 }));

    const view = await verifyOrderPayment(USER_ID, ORDER_ID.toString(), {
      transactionId: TRANSACTION_ID,
    });

    const json = JSON.stringify(view);
    expect(json).not.toContain(TRANSACTION_ID);
    expect(json).not.toContain(CHECKOUT_LINK);
    expect(json).not.toContain('receivedAmountKobo');
    expect(view).not.toHaveProperty('user');
  });

  it('shows the order as it stands when Flutterwave cannot be reached', async () => {
    save(storedOrder());
    verifyTransactionById.mockRejectedValue(new HttpError(502, 'Provider unavailable'));

    const view = await verifyOrderPayment(USER_ID, ORDER_ID.toString(), {
      transactionId: TRANSACTION_ID,
    });

    expect(view).toMatchObject({ paymentStatus: 'pending', status: 'pending' });
  });

  it('does not verify again an order whose payment is already resolved', async () => {
    save(
      storedOrder({
        stockState: 'committed',
        paymentStatus: 'paid',
        status: 'paid',
        payment: { txRef: TX_REF, transactionId: TRANSACTION_ID },
      }),
    );

    await verifyOrderPayment(USER_ID, ORDER_ID.toString(), { transactionId: TRANSACTION_ID });

    expect(verifyTransactionById).not.toHaveBeenCalled();
    expect(verifyTransactionByReference).not.toHaveBeenCalled();
  });

  it('answers 404 for another customer’s order', async () => {
    save(storedOrder({ user: new Types.ObjectId('64b7f0c2a1b2c3d4e5f60002') }));

    await expectHttpError(verifyOrderPayment(USER_ID, ORDER_ID.toString(), {}), {
      status: 404,
      message: 'Order not found',
    });
    expect(verifyTransactionById).not.toHaveBeenCalled();
  });
});

describe('getOrderForUser', () => {
  it('answers 404 for a malformed order ID without querying', async () => {
    await expectHttpError(getOrderForUser(USER_ID, '{"$ne":null}'), { status: 404 });
    expect(orderFindOne).not.toHaveBeenCalled();
  });

  it('only finds this customer’s placed orders', async () => {
    save(storedOrder({ placedAt: null }));

    await expectHttpError(getOrderForUser(USER_ID, ORDER_ID.toString()), { status: 404 });
    expect(orderFindOne).toHaveBeenCalledWith({
      _id: ORDER_ID,
      user: new Types.ObjectId(USER_ID),
      placedAt: { $ne: null },
    });
  });

  it('includes the payment reference and issue, but no internal payment details', async () => {
    save(
      storedOrder({
        stockState: 'released',
        status: 'cancelled',
        paymentStatus: 'refund_pending',
        payment: {
          txRef: TX_REF,
          transactionId: TRANSACTION_ID,
          checkoutLink: CHECKOUT_LINK,
          resolution: { reason: 'late-payment', flaggedAt: NOW },
        },
      }),
    );

    const view = await getOrderForUser(USER_ID, ORDER_ID.toString());

    expect(view).toMatchObject({
      id: ORDER_ID.toString(),
      paymentReference: TX_REF,
      paymentIssue: 'late-payment',
      total: TOTAL,
    });
    expect(JSON.stringify(view)).not.toContain(TRANSACTION_ID);
    expect(JSON.stringify(view)).not.toContain(CHECKOUT_LINK);
  });
});

describe('listOrdersForUser', () => {
  function orderLine(size: number, quantity: number): StoredOrder['items'][number] {
    return {
      product: new Types.ObjectId(PRODUCT_ID),
      name: 'Stride Runner 2',
      slug: 'stride-runner-2',
      size,
      quantity,
      unitPrice: TOTAL,
      lineTotal: TOTAL * quantity,
    };
  }

  /** The query `listOrdersForUser` built: its filter and the chained calls. */
  function listQuery(): { filter: Filter; query: Query<StoredOrder[]> } {
    return {
      filter: orderFind.mock.calls[0]?.[0] ?? {},
      query: orderFind.mock.results[0]?.value as Query<StoredOrder[]>,
    };
  }

  it('asks only for this customer’s placed orders, newest first, at most 50', async () => {
    await listOrdersForUser(USER_ID);

    const { filter, query } = listQuery();
    expect(filter).toEqual({ user: new Types.ObjectId(USER_ID), placedAt: { $ne: null } });
    expect(query.sort).toHaveBeenCalledWith({ placedAt: -1, _id: -1 });
    expect(query.limit).toHaveBeenCalledWith(MAX_ORDER_LIST);
  });

  it('reads only the summary fields, never payment details or the address', async () => {
    await listOrdersForUser(USER_ID);

    const fields = listQuery().query.select.mock.calls[0]?.[0] ?? '';
    expect(fields).not.toMatch(/payment\b|shippingAddress|checkoutKey/);
    expect(fields.split(' ')).toEqual(
      expect.arrayContaining(['items.quantity', 'total', 'paymentStatus', 'status', 'placedAt']),
    );
  });

  it('returns an empty list for a customer with no orders', async () => {
    await expect(listOrdersForUser(USER_ID)).resolves.toEqual([]);
  });

  it('maps each order to a summary, in the order the database returns them', async () => {
    const newer = storedOrder({
      _id: NEW_ORDER_ID,
      placedAt: new Date('2026-12-12T09:00:00.000Z'),
      paymentMethod: 'cod',
      items: [orderLine(40, 2), orderLine(42, 1)],
    });
    const older = storedOrder({ placedAt: new Date('2026-12-10T09:00:00.000Z') });
    orderFind.mockImplementation(() => queryOf(() => [newer, older]));

    const orders = await listOrdersForUser(USER_ID);

    expect(orders).toEqual([
      {
        id: NEW_ORDER_ID.toString(),
        number: NEW_ORDER_ID.toString().slice(-8).toUpperCase(),
        placedAt: '2026-12-12T09:00:00.000Z',
        total: newer.total,
        currency: 'NGN',
        paymentMethod: 'cod',
        paymentStatus: newer.paymentStatus,
        status: newer.status,
        itemCount: 3,
      },
      expect.objectContaining({ id: ORDER_ID.toString(), placedAt: '2026-12-10T09:00:00.000Z' }),
    ]);
  });

  it('never returns internal payment identifiers, the checkout link or the address', async () => {
    const order = storedOrder({
      payment: { txRef: TX_REF, transactionId: TRANSACTION_ID, checkoutLink: CHECKOUT_LINK },
    });
    orderFind.mockImplementation(() => queryOf(() => [order]));

    const [summary] = await listOrdersForUser(USER_ID);

    const json = JSON.stringify(summary);
    expect(json).not.toContain(TX_REF);
    expect(json).not.toContain(TRANSACTION_ID);
    expect(json).not.toContain(CHECKOUT_LINK);
    expect(json).not.toContain(order.shippingAddress.addressLine1);
    expect(Object.keys(summary ?? {}).sort()).toEqual(
      [
        'currency',
        'id',
        'itemCount',
        'number',
        'paymentMethod',
        'paymentStatus',
        'placedAt',
        'status',
        'total',
      ].sort(),
    );
  });
});

// ---------------------------------------------------------------------------
// Placement and the new-checkout path
// ---------------------------------------------------------------------------

describe('placeOrder', () => {
  it('places a COD order: stock committed, cart updated, no payment link', async () => {
    const { result, created } = await placeOrder(CUSTOMER, placeInput('cod'));

    expect(created).toBe(true);
    expect(reserveLine).toHaveBeenCalledWith(
      NEW_ORDER_ID,
      { product: new Types.ObjectId(PRODUCT_ID), size: 40, quantity: 1 },
      expect.any(Date),
    );
    expect(holdCartLines).toHaveBeenCalledTimes(1);
    expect(commitHolds).toHaveBeenCalledWith(NEW_ORDER_ID);
    expect(finishCartReconcileForUser).toHaveBeenCalledWith(USER_ID, NEW_ORDER_ID);
    expect(createPaymentLink).not.toHaveBeenCalled();
    expect(result.payment).toBeUndefined();
    expect(result.order).toMatchObject({ paymentMethod: 'cod', paymentStatus: 'pending' });
    expect(current(NEW_ORDER_ID)?.stockState).toBe('committed');
  });

  it('places a Flutterwave order: stock held, link created for the order total, cart kept', async () => {
    const { result } = await placeOrder(CUSTOMER, placeInput('flutterwave'));

    expect(createPaymentLink).toHaveBeenCalledWith(
      expect.objectContaining({
        txRef: `KICKS-${NEW_ORDER_ID.toString()}`,
        amountKobo: TOTAL,
        redirectUrl: `http://localhost:5173/checkout/confirmation/${NEW_ORDER_ID.toString()}`,
        sessionMinutes: 30,
      }),
    );
    expect(extendHolds).toHaveBeenCalledWith(NEW_ORDER_ID, expect.any(Date));
    expect(orderUpdateOne).toHaveBeenCalledWith(
      { _id: NEW_ORDER_ID },
      { $set: { 'payment.checkoutLink': CHECKOUT_LINK } },
    );
    expect(commitHolds).not.toHaveBeenCalled();
    expect(finishCartReconcileForUser).not.toHaveBeenCalled();
    expect(result.payment).toEqual({ checkoutUrl: CHECKOUT_LINK });
    expect(current(NEW_ORDER_ID)?.stockState).toBe('reserved');
  });

  it('cancels the order and releases its stock when the payment link cannot be created', async () => {
    createPaymentLink.mockRejectedValue(new HttpError(502, 'Provider unavailable'));

    await expectHttpError(placeOrder(CUSTOMER, placeInput('flutterwave')), {
      status: 502,
      message: "We couldn't start the payment. Your cart is unchanged.",
    });
    expect(releaseHolds).toHaveBeenCalledWith(NEW_ORDER_ID);
    expect(releaseCartHolds).toHaveBeenCalledWith(USER_ID, NEW_ORDER_ID);
    expect(current(NEW_ORDER_ID)).toMatchObject({ status: 'cancelled', stockState: 'released' });
  });

  it('aborts and releases what was reserved when a line is short of stock', async () => {
    reserveLine.mockResolvedValue(false);

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message: "We don't have enough of Stride Runner 2 EU 40 left.",
    });
    expect(abortPlacement).toHaveBeenCalledWith(NEW_ORDER_ID);
    expect(releaseHolds).toHaveBeenCalledWith(NEW_ORDER_ID);
    expect(holdCartLines).not.toHaveBeenCalled();
    expect(current(NEW_ORDER_ID)?.stockState).toBe('released');
  });

  it('aborts and releases the stock when the cart changed before it could be held', async () => {
    holdCartLines.mockResolvedValue(false);

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message: 'Your cart changed. Please review it and try again.',
    });
    expect(releaseHolds).toHaveBeenCalledWith(NEW_ORDER_ID);
    expect(commitHolds).not.toHaveBeenCalled();
  });

  it('returns the same order for a repeated submit with the same checkout key', async () => {
    save(storedOrder({ checkoutKey: CHECKOUT_KEY }));

    const { result, created } = await placeOrder(CUSTOMER, placeInput('flutterwave'));

    expect(created).toBe(false);
    expect(result).toEqual({
      order: expect.objectContaining({ id: ORDER_ID.toString() }),
      payment: { checkoutUrl: CHECKOUT_LINK },
    });
    expect(acquireCheckoutLease).not.toHaveBeenCalled();
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it('refuses a second checkout while another holds the lease', async () => {
    acquireCheckoutLease.mockResolvedValue('locked');

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message: 'Checkout is already in progress.',
    });
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it('refuses a checkout without a cart', async () => {
    acquireCheckoutLease.mockResolvedValue('no-cart');

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message: 'Your cart is empty.',
    });
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it('refuses a checkout while cart lines need attention', async () => {
    getCart.mockResolvedValue(cart(cartItem({ status: 'sold-out' })));

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message:
        "Some items in your cart can't be bought as they are. Update your cart and try again.",
    });
    expect(orderCreate).not.toHaveBeenCalled();
    expect(releaseCheckoutLease).toHaveBeenCalledTimes(1);
  });

  it('refuses a cart whose product was archived (an unavailable line), before any stock is taken', async () => {
    getCart.mockResolvedValue(
      cart(cartItem({ status: 'unavailable', product: null, unitPrice: null, lineTotal: 0 })),
    );

    await expectHttpError(placeOrder(CUSTOMER, placeInput('cod')), {
      status: 409,
      message:
        "Some items in your cart can't be bought as they are. Update your cart and try again.",
    });
    expect(orderCreate).not.toHaveBeenCalled();
    expect(reserveLine).not.toHaveBeenCalled();
  });

  describe('a ₦0 order', () => {
    const freeItem = (): CartItem => cartItem({ unitPrice: 0, lineTotal: 0 });

    it('refuses Flutterwave with 409 before creating an order or reserving any stock', async () => {
      getCart.mockResolvedValue(cart(freeItem()));

      await expectHttpError(placeOrder(CUSTOMER, placeInput('flutterwave')), {
        status: 409,
        message: 'Orders with a ₦0 total can only be paid with cash on delivery.',
      });
      expect(orderCreate).not.toHaveBeenCalled();
      expect(reserveLine).not.toHaveBeenCalled();
      expect(holdCartLines).not.toHaveBeenCalled();
      expect(createPaymentLink).not.toHaveBeenCalled();
      expect(releaseCheckoutLease).toHaveBeenCalledTimes(1);
    });

    it('places a cash-on-delivery order as usual', async () => {
      getCart.mockResolvedValue(cart(freeItem()));

      const { result, created } = await placeOrder(CUSTOMER, placeInput('cod'));

      expect(created).toBe(true);
      expect(reserveLine).toHaveBeenCalledTimes(1);
      expect(commitHolds).toHaveBeenCalledWith(NEW_ORDER_ID);
      expect(createPaymentLink).not.toHaveBeenCalled();
      expect(result.payment).toBeUndefined();
      expect(current(NEW_ORDER_ID)?.total).toBe(0);
    });

    it('still allows Flutterwave for the smallest non-zero total', async () => {
      getCart.mockResolvedValue(cart(cartItem({ unitPrice: 100, lineTotal: 100 })));

      const { result } = await placeOrder(CUSTOMER, placeInput('flutterwave'));

      expect(createPaymentLink).toHaveBeenCalledWith(expect.objectContaining({ amountKobo: 100 }));
      expect(result.payment).toEqual({ checkoutUrl: CHECKOUT_LINK });
    });
  });

  it('always releases the checkout lease it took', async () => {
    reserveLine.mockResolvedValue(false);

    await expect(placeOrder(CUSTOMER, placeInput('cod'))).rejects.toBeInstanceOf(HttpError);

    const token = (await acquireCheckoutLease.mock.results[0]?.value) as Date;
    expect(releaseCheckoutLease).toHaveBeenCalledWith(USER_ID, token);
  });

  it('stops with 409 and the earlier order’s ID when an earlier payment went through', async () => {
    const earlier = save(storedOrder());
    earlierPendingOrders(earlier);
    verifyTransactionByReference.mockResolvedValue(transaction());

    await expectHttpError(placeOrder(CUSTOMER, placeInput('flutterwave')), {
      status: 409,
      message: 'Your previous payment went through.',
      orderId: ORDER_ID.toString(),
    });
    expect(current(ORDER_ID)?.paymentStatus).toBe('paid');
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it('flags an earlier mismatched payment for a refund and lets the new checkout go on', async () => {
    const earlier = save(storedOrder());
    earlierPendingOrders(earlier);
    verifyTransactionByReference.mockResolvedValue(transaction({ amount: 50_000 }));

    const { created } = await placeOrder(CUSTOMER, placeInput('cod'));

    expect(created).toBe(true);
    expect(current(ORDER_ID)).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      payment: { resolution: { reason: 'amount-mismatch' } },
    });
    expect(markPaid).not.toHaveBeenCalledWith(ORDER_ID, expect.anything(), expect.anything());
    expect(commitHolds).not.toHaveBeenCalledWith(ORDER_ID);
  });

  it('cancels an earlier unpaid order and releases its stock before reading the cart', async () => {
    const earlier = save(storedOrder({ reservationExpiresAt: new Date(Date.now() + 20 * MINUTE) }));
    earlierPendingOrders(earlier);
    verifyTransactionByReference.mockResolvedValue(null);

    await placeOrder(CUSTOMER, placeInput('cod'));

    expect(markPaymentFailed).toHaveBeenCalledWith(ORDER_ID);
    expect(current(ORDER_ID)).toMatchObject({ status: 'cancelled', stockState: 'released' });
  });
});

// ---------------------------------------------------------------------------
// Recovery (used by the sweeper and per customer)
// ---------------------------------------------------------------------------

describe('findRecoveryCandidates', () => {
  async function filterFor(
    category: Parameters<typeof findRecoveryCandidates>[0],
    options: { userId?: string; excludeIds?: Types.ObjectId[] } = {},
  ): Promise<Filter> {
    await findRecoveryCandidates(category, { now: NOW, limit: 50, ...options });
    return orderFind.mock.calls[0]?.[0] ?? {};
  }

  it.each([
    ['expired-placement', { stockState: 'reserving', reservationExpiresAt: { $lte: NOW } }],
    ['expired-payment', { stockState: 'reserved', reservationExpiresAt: { $lte: NOW } }],
    ['committing', { stockState: 'committing' }],
    ['releasing', { stockState: 'releasing' }],
    [
      'cart-reconcile',
      { cartState: 'pending', updatedAt: { $lte: new Date(NOW.getTime() - 30_000) } },
    ],
  ] as const)('queries %s work on its own', async (category, expected) => {
    expect(await filterFor(category)).toEqual(expected);
  });

  it('sorts every category by hold expiry, oldest first, and limits the batch', async () => {
    await findRecoveryCandidates('expired-payment', { now: NOW, limit: RECOVERY_BATCH_SIZE });

    const query = orderFind.mock.results[0]?.value as Query<StoredOrder[]>;
    expect(query.sort).toHaveBeenCalledWith({ reservationExpiresAt: 1, _id: 1 });
    expect(query.limit).toHaveBeenCalledWith(RECOVERY_BATCH_SIZE);
  });

  it('skips orders in backoff', async () => {
    const excluded = [new Types.ObjectId('64b7f0c2a1b2c3d4e5f60990')];

    expect(await filterFor('expired-payment', { excludeIds: excluded })).toMatchObject({
      _id: { $nin: excluded },
    });
  });

  it('limits a customer’s recovery to their orders, without the cart grace period', async () => {
    expect(await filterFor('cart-reconcile', { userId: USER_ID })).toEqual({
      cartState: 'pending',
      user: new Types.ObjectId(USER_ID),
    });
  });
});

describe('recoverOrder', () => {
  it('defers an expired payment without changing anything when Flutterwave is unreachable', async () => {
    const order = save(storedOrder());
    verifyTransactionByReference.mockRejectedValue(new HttpError(502, 'Provider unavailable'));

    await expect(recoverOrder(order, NOW)).resolves.toBe('deferred');
    expect(expireUnpaidOrder).not.toHaveBeenCalled();
    expect(releaseHolds).not.toHaveBeenCalled();
    expect(current(ORDER_ID)).toMatchObject({ stockState: 'reserved', paymentStatus: 'pending' });
  });

  it('confirms an expired hold whose payment succeeded', async () => {
    const order = save(storedOrder());
    verifyTransactionByReference.mockResolvedValue(transaction());

    await expect(recoverOrder(order, NOW)).resolves.toBe('done');
    expect(current(ORDER_ID)).toMatchObject({ paymentStatus: 'paid', stockState: 'committed' });
  });

  it('flags a mismatched successful payment instead of paying or expiring the order', async () => {
    const order = save(storedOrder());
    verifyTransactionByReference.mockResolvedValue(transaction({ amount: 50_000 }));

    await expect(recoverOrder(order, NOW)).resolves.toBe('done');
    expect(cancelMismatchedPayment).toHaveBeenCalledTimes(1);
    expect(expireUnpaidOrder).not.toHaveBeenCalled();
    expect(current(ORDER_ID)).toMatchObject({
      paymentStatus: 'refund_pending',
      payment: { resolution: { reason: 'amount-mismatch' } },
    });
    expectNeverPaidOrFulfilled(ORDER_ID);
  });

  it('extends the hold of a payment Flutterwave still reports as pending', async () => {
    const order = save(storedOrder());
    verifyTransactionByReference.mockResolvedValue(transaction({ status: 'pending' }));

    await expect(recoverOrder(order, NOW)).resolves.toBe('done');
    const extended = new Date(NOW.getTime() + 15 * MINUTE);
    expect(extendPaymentWindow).toHaveBeenCalledWith(
      ORDER_ID,
      order.reservationExpiresAt,
      extended,
    );
    expect(extendHolds).toHaveBeenCalledWith(ORDER_ID, extended);
    expect(current(ORDER_ID)?.stockState).toBe('reserved');
  });

  it('never extends a pending payment past 2 hours after placement', async () => {
    const order = save(storedOrder({ placedAt: new Date(NOW.getTime() - 2 * 60 * MINUTE) }));
    verifyTransactionByReference.mockResolvedValue(transaction({ status: 'pending' }));

    await recoverOrder(order, NOW);

    expect(extendPaymentWindow).not.toHaveBeenCalled();
    expect(current(ORDER_ID)).toMatchObject({ status: 'cancelled', stockState: 'released' });
  });

  it('expires an unpaid hold and releases its stock once Flutterwave has no payment', async () => {
    const order = save(storedOrder());

    await recoverOrder(order, NOW);

    expect(expireUnpaidOrder).toHaveBeenCalledWith(ORDER_ID, NOW);
    expect(releaseHolds).toHaveBeenCalledTimes(1);
    expect(current(ORDER_ID)).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'failed',
      stockState: 'released',
    });
  });

  it('leaves a payment whose window has not passed alone', async () => {
    const order = save(storedOrder({ reservationExpiresAt: new Date(NOW.getTime() + MINUTE) }));

    await recoverOrder(order, NOW);

    expect(verifyTransactionByReference).not.toHaveBeenCalled();
    expect(current(ORDER_ID)?.stockState).toBe('reserved');
  });

  it('releases a placement whose lease expired', async () => {
    const order = save(storedOrder({ stockState: 'reserving', placedAt: null, payment: null }));

    await recoverOrder(order, NOW);

    expect(claimExpiredPlacement).toHaveBeenCalledWith(ORDER_ID, NOW);
    expect(current(ORDER_ID)?.stockState).toBe('released');
  });

  it('finishes an interrupted commit and cart update', async () => {
    const order = save(
      storedOrder({ stockState: 'committing', paymentStatus: 'paid', cartState: 'pending' }),
    );

    await recoverOrder(order, NOW);

    expect(commitHolds).toHaveBeenCalledWith(ORDER_ID);
    expect(finishCartReconcileForUser).toHaveBeenCalledWith(USER_ID, ORDER_ID);
    expect(current(ORDER_ID)).toMatchObject({ stockState: 'committed', cartState: 'reconciled' });
  });

  it('finishes an interrupted release', async () => {
    const order = save(cancelled(storedOrder()));

    await recoverOrder(order, NOW);

    expect(releaseHolds).toHaveBeenCalledWith(ORDER_ID);
    expect(current(ORDER_ID)?.stockState).toBe('released');
  });
});

describe('recoverCustomerOrders', () => {
  it('runs every category for this customer and recovers an order found twice only once', async () => {
    const order = save(
      storedOrder({ stockState: 'committing', paymentStatus: 'paid', cartState: 'pending' }),
    );
    orderFind.mockImplementation(() => queryOf(() => [order]));

    await recoverCustomerOrders(USER_ID, NOW);

    expect(orderFind).toHaveBeenCalledTimes(5);
    for (const [filter] of orderFind.mock.calls) {
      expect(filter).toMatchObject({ user: new Types.ObjectId(USER_ID) });
    }
    expect(commitHolds).toHaveBeenCalledTimes(1);
  });
});
