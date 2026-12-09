/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose types Date paths as its own NativeDate class, so real `Date` values
 * in query filters (e.g. `{ $lte: now }`) are flagged; they are fully type-checked. */
import type { QueryFilter, Types, UpdateQuery } from 'mongoose';

import type { OrderStatus, PaymentIssueReason, PaymentMethod, PaymentStatus } from '@kicks/shared';

import { Order, type CartState, type OrderFields, type StockState } from '../models/order.js';

/**
 * The order state machine (plans/feat/checkout.md, "Order state machine").
 *
 * Every change to an order's `stockState`, `paymentStatus`, `status` or
 * `cartState` is one of these functions: a single conditional
 * `findOneAndUpdate` whose filter names the state it expects. Each returns the
 * updated order, or `null` when the expected state no longer holds because
 * another actor (placement, webhook, customer return, sweeper) got there first.
 * The caller then reloads the order and acts on its current state.
 * No other module may write these four fields.
 */

/** An order as read from the database (a lean document). */
export interface StoredOrder {
  _id: Types.ObjectId;
  user: Types.ObjectId;
  checkoutKey: string;
  items: {
    product: Types.ObjectId;
    name: string;
    slug: string;
    imageUrl?: string | null;
    size: number;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  shippingAddress: {
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string | null;
    city: string;
    state: string;
  };
  subtotal: number;
  deliveryFee: number;
  total: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  payment?: {
    txRef?: string | null;
    transactionId?: string | null;
    verifiedAt?: Date | null;
    checkoutLink?: string | null;
    resolution?: {
      reason?: PaymentIssueReason | null;
      flaggedAt?: Date | null;
      resolvedAt?: Date | null;
      receivedAmountKobo?: number | null;
      receivedCurrency?: string | null;
      expectedAmountKobo?: number | null;
    } | null;
  } | null;
  stockState: StockState;
  cartState: CartState;
  reservationExpiresAt: Date;
  placedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type OrderDocumentFields = OrderFields & { _id: Types.ObjectId };
type Filter = QueryFilter<OrderDocumentFields>;
type Update = UpdateQuery<OrderDocumentFields>;

async function transition(filter: Filter, update: Update): Promise<StoredOrder | null> {
  return Order.findOneAndUpdate(filter, update, {
    returnDocument: 'after',
    runValidators: true,
  }).lean<StoredOrder>();
}

/** The fields every cancellation sets: stock goes back, the order is cancelled, the payment failed. */
const CANCELLED = {
  stockState: 'releasing',
  status: 'cancelled',
  paymentStatus: 'failed',
} as const;

/** T1: COD placement completes. The stock is sold and the cart must be reconciled. */
export async function completeCodPlacement(
  orderId: Types.ObjectId,
  now: Date,
): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserving' },
    {
      $set: {
        stockState: 'committing',
        cartState: 'pending',
        placedAt: now,
        status: 'pending',
        paymentStatus: 'pending',
      },
    },
  );
}

/** T2: Flutterwave placement completes. The stock is held for the payment window. */
export async function completeOnlinePlacement(
  orderId: Types.ObjectId,
  now: Date,
  txRef: string,
  expiresAt: Date,
): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserving' },
    {
      $set: {
        stockState: 'reserved',
        placedAt: now,
        'payment.txRef': txRef,
        reservationExpiresAt: expiresAt,
      },
    },
  );
}

/** T3: placement aborts (a line is short of stock, or the cart changed). */
export async function abortPlacement(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition({ _id: orderId, stockState: 'reserving' }, { $set: CANCELLED });
}

/** T4: the sweeper claims a placement whose lease expired. Loses to T1 / T2. */
export async function claimExpiredPlacement(
  orderId: Types.ObjectId,
  now: Date,
): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserving', reservationExpiresAt: { $lte: now } },
    { $set: CANCELLED },
  );
}

/** T5: the payment link could not be created. */
export async function cancelUnstartedPayment(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserved', paymentStatus: 'pending' },
    { $set: CANCELLED },
  );
}

/**
 * T6: a verified successful payment while the stock is still held. Only the
 * first caller wins. The unique `payment.transactionId` index also stops one
 * transaction from paying two orders (the caller handles the duplicate-key error).
 */
export async function markPaid(
  orderId: Types.ObjectId,
  transactionId: string,
  now: Date,
): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserved', paymentStatus: 'pending' },
    {
      $set: {
        stockState: 'committing',
        paymentStatus: 'paid',
        status: 'paid',
        cartState: 'pending',
        'payment.transactionId': transactionId,
        'payment.verifiedAt': now,
      },
    },
  );
}

/** T7: a verified failed or cancelled payment. */
export async function markPaymentFailed(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserved', paymentStatus: 'pending' },
    { $set: CANCELLED },
  );
}

/** T8: the sweeper ends an expired payment window (verified as not successful). */
export async function expireUnpaidOrder(
  orderId: Types.ObjectId,
  now: Date,
): Promise<StoredOrder | null> {
  return transition(
    {
      _id: orderId,
      stockState: 'reserved',
      paymentStatus: 'pending',
      reservationExpiresAt: { $lte: now },
    },
    { $set: CANCELLED },
  );
}

/**
 * T9: Flutterwave still reports the payment as pending, so the hold is extended.
 * A compare-and-set on the exact expiry the sweeper read.
 */
export async function extendPaymentWindow(
  orderId: Types.ObjectId,
  readExpiresAt: Date,
  newExpiresAt: Date,
): Promise<StoredOrder | null> {
  return transition(
    {
      _id: orderId,
      stockState: 'reserved',
      paymentStatus: 'pending',
      reservationExpiresAt: readExpiresAt,
    },
    { $set: { reservationExpiresAt: newExpiresAt } },
  );
}

/** The audit record kept when a verified payment is flagged for a refund. */
export interface PaymentResolution {
  reason: PaymentIssueReason;
  flaggedAt: Date;
  /** What Flutterwave reported, converted to kobo. */
  receivedAmountKobo: number;
  receivedCurrency: string;
  /** The order total the payment was checked against, in kobo. */
  expectedAmountKobo: number;
}

/**
 * T10: a verified successful payment that can't pay an order whose stock was
 * already released (a late payment, or a wrong amount or currency arriving after
 * cancellation). The order is never revived and no stock is taken: the payment
 * is flagged for a refund and `status` stays `cancelled`.
 */
export async function flagPaymentForRefund(
  orderId: Types.ObjectId,
  transactionId: string,
  now: Date,
  resolution: PaymentResolution,
): Promise<StoredOrder | null> {
  return transition(
    {
      _id: orderId,
      stockState: { $in: ['releasing', 'released'] },
      paymentStatus: { $in: ['pending', 'failed'] },
      'payment.transactionId': null,
    },
    {
      $set: {
        paymentStatus: 'refund_pending',
        'payment.transactionId': transactionId,
        'payment.verifiedAt': now,
        'payment.resolution': resolution,
      },
    },
  );
}

/**
 * T14: Flutterwave reports a successful transaction for an order whose stock is
 * still held, but for the wrong amount or currency. The order is never paid:
 * it is cancelled, its stock goes back (T12 follows) and the payment is flagged
 * for a refund investigation, with what was received recorded for audit. Same
 * filter as T6 and T7, so exactly one of them can win.
 */
export async function cancelMismatchedPayment(
  orderId: Types.ObjectId,
  transactionId: string,
  now: Date,
  resolution: PaymentResolution,
): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'reserved', paymentStatus: 'pending' },
    {
      $set: {
        stockState: 'releasing',
        status: 'cancelled',
        paymentStatus: 'refund_pending',
        'payment.transactionId': transactionId,
        'payment.verifiedAt': now,
        'payment.resolution': resolution,
      },
    },
  );
}

/** T11 (order part): the product holds were committed. */
export async function markCommitted(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'committing' },
    { $set: { stockState: 'committed' } },
  );
}

/** T12 (order part): the product holds and cart holds were released. */
export async function markReleased(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition(
    { _id: orderId, stockState: 'releasing' },
    { $set: { stockState: 'released' } },
  );
}

/** T13 (order part): the ordered pairs were taken out of the cart. */
export async function markCartReconciled(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return transition({ _id: orderId, cartState: 'pending' }, { $set: { cartState: 'reconciled' } });
}
