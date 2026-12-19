/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose types Date paths as its own NativeDate class, so real `Date` values
 * in query filters (e.g. `{ $lte: now }`) are flagged; they are fully type-checked. */
import { mongo, Types } from 'mongoose';

import {
  MAX_ORDER_LIST,
  orderIdSchema,
  type CartItem,
  type Order as OrderView,
  type OrderSummary,
  type PlaceOrderInput,
  type PaymentIssueReason,
  type PlaceOrderResult,
  type PublicUser,
  type ShippingAddress,
  type VerifyPaymentInput,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { Order } from '../models/order.js';
import {
  acquireCheckoutLease,
  finishCartReconcile as finishCartReconcileForUser,
  getCart,
  holdCartLines,
  releaseCartHolds,
  releaseCheckoutLease,
} from './cart-service.js';
import { flutterwaveAmountToKobo } from './flutterwave-amount.js';
import {
  createPaymentLink,
  disablePaymentLink,
  verifyTransactionById,
  verifyTransactionByReference,
  type VerifiedTransaction,
  type VerifyResult,
} from './flutterwave-client.js';
import {
  abortPlacement,
  cancelUnstartedPayment,
  claimExpiredPlacement,
  completeCodPlacement,
  completeOnlinePlacement,
  expireUnpaidOrder,
  cancelMismatchedPayment,
  extendPaymentWindow,
  flagPaymentForRefund,
  markCommitted,
  markPaid,
  markPaymentFailed,
  markReleased,
  type PaymentResolution,
  type StoredOrder,
} from './order-transitions.js';
import { getFlutterwaveConfig } from './payment-config.js';
import { commitHolds, extendHolds, releaseHolds, reserveLine } from './stock-service.js';

/** How long placement may take before the sweeper may claim it (the placement lease). */
const PLACEMENT_LEASE_MS = 2 * 60 * 1000;
/** How much longer a payment Flutterwave still reports as pending may hold its stock. */
const PENDING_EXTENSION_MS = 15 * 60 * 1000;
/** No hold lasts longer than this after placement; later payments become refunds. */
const MAX_HOLD_AFTER_PLACEMENT_MS = 2 * 60 * 60 * 1000;
/** The sweeper leaves a pending cart reconciliation this long to the request that started it. */
const CART_RECONCILE_GRACE_MS = 30 * 1000;
/** Orders handled per recovery query. */
export const RECOVERY_BATCH_SIZE = 50;
const DUPLICATE_KEY_CODE = 11000;
const STORE_CURRENCY_CODE = 'NGN';
/** Flutterwave redirect statuses that mean the customer did not pay. */
const NOT_PAID_REDIRECT_STATUSES = new Set(['cancelled', 'failed']);

const ORDER_NOT_FOUND = 'Order not found';
const CHECKOUT_IN_PROGRESS = 'Checkout is already in progress.';
const CHECKOUT_TRY_AGAIN = 'Please try again.';
const CART_EMPTY = 'Your cart is empty.';
const CART_HAS_ISSUES =
  "Some items in your cart can't be bought as they are. Update your cart and try again.";
const CART_CHANGED = 'Your cart changed. Please review it and try again.';
/** Flutterwave can't charge ₦0, so a free order must be cash on delivery (docs/payments.md). */
export const ZERO_TOTAL_NEEDS_COD =
  'Orders with a ₦0 total can only be paid with cash on delivery.';
const CHECKOUT_TOO_SLOW = 'Checkout took too long. Please try again.';
const PAYMENT_NOT_STARTED = "We couldn't start the payment. Your cart is unchanged.";
const PREVIOUS_PAYMENT_WENT_THROUGH = 'Your previous payment went through.';

function notEnoughStockMessage(name: string, size: number): string {
  return `We don't have enough of ${name} EU ${size} left.`;
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY_CODE;
}

function txRefFor(orderId: Types.ObjectId): string {
  return `KICKS-${orderId.toString()}`;
}

function orderNumber(orderId: Types.ObjectId): string {
  return orderId.toString().slice(-8).toUpperCase();
}

/** The customer's view of an order. Internal payment IDs and the checkout link are never included. */
export function toOrderView(order: StoredOrder): OrderView {
  const address = order.shippingAddress;
  const shippingAddress: ShippingAddress = {
    fullName: address.fullName,
    phone: address.phone,
    addressLine1: address.addressLine1,
    ...(address.addressLine2 ? { addressLine2: address.addressLine2 } : {}),
    city: address.city,
    state: address.state as ShippingAddress['state'],
  };

  return {
    id: order._id.toString(),
    number: orderNumber(order._id),
    items: order.items.map((item) => ({
      productId: item.product.toString(),
      name: item.name,
      slug: item.slug,
      ...(item.imageUrl ? { imageUrl: item.imageUrl } : {}),
      size: item.size,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.lineTotal,
    })),
    shippingAddress,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    status: order.status,
    paymentReference: order.payment?.txRef ?? null,
    paymentIssue: order.payment?.resolution?.reason ?? null,
    placedAt: (order.placedAt ?? order.createdAt).toISOString(),
  };
}

async function loadOrder(orderId: Types.ObjectId): Promise<StoredOrder | null> {
  return Order.findById(orderId).lean<StoredOrder>();
}

async function reloadOrder(orderId: Types.ObjectId): Promise<StoredOrder> {
  const order = await loadOrder(orderId);
  if (!order) {
    throw new Error(`Order ${orderId.toString()} disappeared during a state change.`);
  }
  return order;
}

/** A placed order owned by this user. Anything else is a 404, so existence is never revealed. */
async function findOwnedPlacedOrder(userId: string, rawOrderId: unknown): Promise<StoredOrder> {
  const parsed = orderIdSchema.safeParse(rawOrderId);
  if (!parsed.success) {
    throw new HttpError(404, ORDER_NOT_FOUND);
  }
  const order = await Order.findOne({
    _id: new Types.ObjectId(parsed.data),
    user: new Types.ObjectId(userId),
    placedAt: { $ne: null },
  }).lean<StoredOrder>();
  if (!order) {
    throw new HttpError(404, ORDER_NOT_FOUND);
  }
  return order;
}

/** GET /api/orders/:orderId: one of the customer's placed orders. */
export async function getOrderForUser(userId: string, orderId: unknown): Promise<OrderView> {
  return toOrderView(await findOwnedPlacedOrder(userId, orderId));
}

/** The stored fields a list row needs; everything else is left in the database. */
type StoredOrderSummary = Pick<
  StoredOrder,
  | '_id'
  | 'total'
  | 'currency'
  | 'paymentMethod'
  | 'paymentStatus'
  | 'status'
  | 'placedAt'
  | 'createdAt'
> & { items: Pick<StoredOrder['items'][number], 'quantity'>[] };

const ORDER_SUMMARY_FIELDS =
  '_id items.quantity total currency paymentMethod paymentStatus status placedAt createdAt';

/** One row of the customer's order list. Like `toOrderView`, no internal payment IDs. */
export function toOrderSummary(order: StoredOrderSummary): OrderSummary {
  return {
    id: order._id.toString(),
    number: orderNumber(order._id),
    placedAt: (order.placedAt ?? order.createdAt).toISOString(),
    total: order.total,
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    status: order.status,
    itemCount: order.items.reduce((count, item) => count + item.quantity, 0),
  };
}

/**
 * GET /api/orders: the customer's placed orders, newest first, at most
 * `MAX_ORDER_LIST`. Owned by `userId` only; unfinished placements are left out.
 */
export async function listOrdersForUser(userId: string): Promise<OrderSummary[]> {
  const orders = await Order.find({
    user: new Types.ObjectId(userId),
    placedAt: { $ne: null },
  })
    .sort({ placedAt: -1, _id: -1 })
    .limit(MAX_ORDER_LIST)
    .select(ORDER_SUMMARY_FIELDS)
    .lean<StoredOrderSummary[]>();
  return orders.map(toOrderSummary);
}

// ---------------------------------------------------------------------------
// Finishers: complete a transition's product and cart work. Each is safe to
// repeat and is reused by placement, payment confirmation and the sweeper.
// ---------------------------------------------------------------------------

/** T11: commits the order's holds (stock stays taken), then marks it committed. */
export async function finishCommit(orderId: Types.ObjectId): Promise<void> {
  await commitHolds(orderId);
  await markCommitted(orderId);
}

/**
 * T12: restores the order's held stock, clears its cart holds (C2), then marks
 * it released. A Flutterwave link is disabled once, by the caller that completes
 * the release, so a cancelled order can't be paid later (best effort).
 */
export async function finishRelease(orderId: Types.ObjectId): Promise<void> {
  const order = await Order.findById(orderId)
    .select('+payment.checkoutLink user paymentMethod')
    .lean<Pick<StoredOrder, '_id' | 'user' | 'paymentMethod' | 'payment'>>();
  if (!order) {
    return;
  }
  await releaseHolds(orderId);
  await releaseCartHolds(order.user.toString(), orderId);
  const released = await markReleased(orderId);
  const link = order.payment?.checkoutLink;
  if (released && order.paymentMethod === 'flutterwave' && link) {
    await disablePaymentLink(link);
  }
}

/** T13: takes the ordered pairs out of the customer's cart, then marks the order reconciled. */
export async function finishCartReconcile(order: Pick<StoredOrder, '_id' | 'user'>): Promise<void> {
  await finishCartReconcileForUser(order.user.toString(), order._id);
}

// ---------------------------------------------------------------------------
// Payment confirmation
// ---------------------------------------------------------------------------

/**
 * What a verified transaction means for this order. The browser redirect and
 * the webhook body are never trusted: this runs on Flutterwave's verify response.
 * - `pays`: it succeeded, belongs to this order, is in naira and covers the total;
 * - `mismatch`: it succeeded for this order, but in the wrong currency or for
 *   less than the total. It never pays the order (see flagMismatchedPayment);
 * - `not-successful`: anything else (failed, pending, or another order's reference).
 */
type PaymentCheck =
  | { result: 'pays' }
  | {
      result: 'mismatch';
      reason: Extract<PaymentIssueReason, 'amount-mismatch' | 'currency-mismatch'>;
    }
  | { result: 'not-successful' };

function checkPayment(transaction: VerifiedTransaction, order: StoredOrder): PaymentCheck {
  if (transaction.status !== 'successful') {
    return { result: 'not-successful' };
  }
  if (transaction.txRef !== order.payment?.txRef) {
    console.warn(
      `[payments] transaction ${transaction.id} has another reference than order ${order._id.toString()}; ignored for this order`,
    );
    return { result: 'not-successful' };
  }
  if (transaction.currency !== STORE_CURRENCY_CODE) {
    return { result: 'mismatch', reason: 'currency-mismatch' };
  }
  if (flutterwaveAmountToKobo(transaction.amount) < order.total) {
    return { result: 'mismatch', reason: 'amount-mismatch' };
  }
  return { result: 'pays' };
}

/** The audit record for a payment flagged for a refund. */
function refundResolution(
  reason: PaymentIssueReason,
  transaction: VerifiedTransaction,
  order: StoredOrder,
  now: Date,
): PaymentResolution {
  return {
    reason,
    flaggedAt: now,
    receivedAmountKobo: flutterwaveAmountToKobo(transaction.amount),
    receivedCurrency: transaction.currency,
    expectedAmountKobo: order.total,
  };
}

/**
 * T10 for an order whose stock was already released: the payment is flagged
 * for a refund and the order stays cancelled. Repeats find the same
 * transaction recorded and change nothing.
 */
async function flagReleasedOrderPayment(
  order: StoredOrder,
  transaction: VerifiedTransaction,
  reason: PaymentIssueReason,
  now: Date,
): Promise<StoredOrder> {
  let flagged: StoredOrder | null = null;
  try {
    flagged = await flagPaymentForRefund(
      order._id,
      transaction.id,
      now,
      refundResolution(reason, transaction, order, now),
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
  }
  if (flagged) {
    console.warn(`[payments] refund required for order ${order._id.toString()} (${reason})`);
    return flagged;
  }
  return reloadOrder(order._id);
}

/**
 * Applies a verified successful payment (T6). Only the first caller wins and
 * finishes the commit and the cart. A caller that loses acts on the current
 * state: the same transaction already paid is a no-op; an order whose stock was
 * released gets the payment flagged for a refund (T10), never revived.
 */
async function confirmPaid(
  order: StoredOrder,
  transaction: VerifiedTransaction,
): Promise<StoredOrder> {
  const now = new Date();
  let paid: StoredOrder | null;
  try {
    paid = await markPaid(order._id, transaction.id, now);
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    console.error(
      `[payments] transaction ${transaction.id} is already recorded on another order; order ${order._id.toString()} not marked paid`,
    );
    return reloadOrder(order._id);
  }

  if (paid) {
    await finishCommit(paid._id);
    await finishCartReconcile(paid);
    return reloadOrder(paid._id);
  }

  const current = await reloadOrder(order._id);
  if (current.payment?.transactionId === transaction.id) {
    return current;
  }
  if (current.stockState === 'releasing' || current.stockState === 'released') {
    return flagReleasedOrderPayment(current, transaction, 'late-payment', now);
  }
  return current;
}

/**
 * A successful transaction for the wrong amount or currency never pays the
 * order and is never fulfilled. While the stock is held, T14 cancels the order
 * and flags the payment for a refund investigation in one update, then T12
 * releases the stock. If the order was already cancelled, T10 flags it. No
 * refund is started automatically; docs/payments.md has the manual process.
 */
async function flagMismatchedPayment(
  order: StoredOrder,
  transaction: VerifiedTransaction,
  reason: Extract<PaymentIssueReason, 'amount-mismatch' | 'currency-mismatch'>,
): Promise<StoredOrder> {
  const now = new Date();
  const id = order._id.toString();
  let cancelled: StoredOrder | null;
  try {
    cancelled = await cancelMismatchedPayment(
      order._id,
      transaction.id,
      now,
      refundResolution(reason, transaction, order, now),
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
    console.error(
      `[payments] transaction ${transaction.id} is already recorded on another order; order ${id} not flagged`,
    );
    return reloadOrder(order._id);
  }

  if (cancelled) {
    await finishRelease(cancelled._id);
    console.warn(`[payments] refund review required for order ${id} (${reason})`);
    return reloadOrder(order._id);
  }

  const current = await reloadOrder(order._id);
  if (current.payment?.transactionId === transaction.id) {
    return current;
  }
  if (current.stockState === 'releasing' || current.stockState === 'released') {
    return flagReleasedOrderPayment(current, transaction, reason, now);
  }
  console.warn(
    `[payments] transaction ${transaction.id} (${reason}) arrived for order ${id} in state ${current.stockState}/${current.paymentStatus}; needs manual review`,
  );
  return current;
}

/** Applies a successful verified transaction: confirm it, or flag a mismatch. */
async function applySuccessfulPayment(
  order: StoredOrder,
  transaction: VerifiedTransaction,
  check: Exclude<PaymentCheck, { result: 'not-successful' }>,
): Promise<StoredOrder> {
  return check.result === 'pays'
    ? confirmPaid(order, transaction)
    : flagMismatchedPayment(order, transaction, check.reason);
}

/** T7, then T12: a verified failed or cancelled payment. The cart is untouched. */
async function cancelFailedPayment(order: StoredOrder): Promise<StoredOrder> {
  const cancelled = await markPaymentFailed(order._id);
  if (cancelled) {
    await finishRelease(cancelled._id);
  }
  return reloadOrder(order._id);
}

/**
 * Acts on a verification result for an order:
 * - a successful payment for this order is confirmed (or flagged if late);
 * - a successful payment for the wrong amount or currency is flagged, never paid;
 * - a failed payment, or no transaction with a cancelled/failed redirect, cancels it;
 * - anything else (still pending) is left for the webhook or the sweeper.
 */
async function applyVerification(
  order: StoredOrder,
  transaction: VerifyResult,
  redirectStatus?: string,
): Promise<StoredOrder> {
  if (transaction) {
    const check = checkPayment(transaction, order);
    if (check.result !== 'not-successful') {
      return applySuccessfulPayment(order, transaction, check);
    }
  }
  const failed = transaction !== null && transaction.status === 'failed';
  const abandoned =
    transaction === null &&
    redirectStatus !== undefined &&
    NOT_PAID_REDIRECT_STATUSES.has(redirectStatus.toLowerCase());
  if (failed || abandoned) {
    return cancelFailedPayment(order);
  }
  return order;
}

export interface PaymentReference {
  /** A Flutterwave transaction ID, e.g. from the webhook or the redirect. */
  transactionId?: string | undefined;
  /** The order's `tx_ref`, when known. A transaction for another reference is ignored. */
  txRef?: string | undefined;
  /** The redirect's `status` query value: only a hint, used when no transaction exists. */
  redirectStatus?: string | undefined;
}

/**
 * The one confirmation path for both the webhook and the customer's return.
 * Re-verifies with Flutterwave (by ID, else by reference), finds the order by
 * the verified `tx_ref`, and applies the result. Idempotent. Returns the order,
 * or null when no order matches.
 */
export async function confirmFlutterwavePayment(
  reference: PaymentReference,
): Promise<StoredOrder | null> {
  let transaction: VerifyResult = null;
  if (reference.transactionId) {
    transaction = await verifyTransactionById(reference.transactionId);
    if (transaction && reference.txRef && transaction.txRef !== reference.txRef) {
      transaction = null;
    }
  }
  if (!transaction && reference.txRef) {
    transaction = await verifyTransactionByReference(reference.txRef);
  }

  const txRef = transaction?.txRef ?? reference.txRef;
  if (!txRef) {
    return null;
  }
  const order = await Order.findOne({ 'payment.txRef': txRef }).lean<StoredOrder>();
  if (!order) {
    return null;
  }
  return applyVerification(order, transaction, reference.redirectStatus);
}

// ---------------------------------------------------------------------------
// Recovery: expired holds and unfinished work (used by the sweeper and per customer)
// ---------------------------------------------------------------------------

/**
 * The kinds of recovery work. Each has its own indexed query, ordered by
 * `reservationExpiresAt` (oldest first), so orders stuck in one category never
 * hold up another.
 */
export const RECOVERY_CATEGORIES = [
  'expired-placement',
  'expired-payment',
  'committing',
  'releasing',
  'cart-reconcile',
] as const;

export type RecoveryCategory = (typeof RECOVERY_CATEGORIES)[number];

/** `done` when the order was handled; `deferred` when it could not progress (e.g. Flutterwave unreachable). */
export type RecoveryOutcome = 'done' | 'deferred';

function recoveryFilter(category: RecoveryCategory, now: Date, userId?: string) {
  switch (category) {
    case 'expired-placement':
      return { stockState: 'reserving' as const, reservationExpiresAt: { $lte: now } };
    case 'expired-payment':
      return { stockState: 'reserved' as const, reservationExpiresAt: { $lte: now } };
    case 'committing':
      return { stockState: 'committing' as const };
    case 'releasing':
      return { stockState: 'releasing' as const };
    case 'cart-reconcile':
      // The sweeper leaves a fresh reconciliation to the request that started it.
      return userId
        ? { cartState: 'pending' as const }
        : {
            cartState: 'pending' as const,
            updatedAt: { $lte: new Date(now.getTime() - CART_RECONCILE_GRACE_MS) },
          };
  }
}

/**
 * Orders in one recovery category, oldest hold first. The stock-state queries
 * use the `{ stockState, reservationExpiresAt }` index and the cart query the
 * `{ cartState, updatedAt }` index. `excludeIds` lets the sweeper skip orders
 * it recently could not progress, so they can't keep the head of the queue.
 */
export async function findRecoveryCandidates(
  category: RecoveryCategory,
  options: { now: Date; userId?: string | undefined; limit: number; excludeIds?: Types.ObjectId[] },
): Promise<StoredOrder[]> {
  const { now, userId, limit, excludeIds = [] } = options;
  return Order.find({
    ...recoveryFilter(category, now, userId),
    ...(userId ? { user: new Types.ObjectId(userId) } : {}),
    ...(excludeIds.length > 0 ? { _id: { $nin: excludeIds } } : {}),
  })
    .sort({ reservationExpiresAt: 1, _id: 1 })
    .limit(limit)
    .lean<StoredOrder[]>();
}

/** A held Flutterwave order whose window passed: verify first, never release on a guess. */
async function recoverExpiredPayment(order: StoredOrder, now: Date): Promise<RecoveryOutcome> {
  const id = order._id.toString();
  const txRef = order.payment?.txRef;
  let transaction: VerifyResult = null;
  if (txRef) {
    try {
      transaction = await verifyTransactionByReference(txRef);
    } catch {
      // Flutterwave unreachable: change nothing, retry later.
      console.warn(`[reservations] could not verify order ${id}; will retry`);
      return 'deferred';
    }
  }

  if (transaction) {
    const check = checkPayment(transaction, order);
    if (check.result !== 'not-successful') {
      // A valid payment is confirmed; a mismatched one is flagged, never treated as paid.
      await applySuccessfulPayment(order, transaction, check);
      console.log(`[reservations] resolved successful transaction for expired hold on order ${id}`);
      return 'done';
    }
  }

  const placedAt = order.placedAt ?? order.createdAt;
  const hardLimit = new Date(placedAt.getTime() + MAX_HOLD_AFTER_PLACEMENT_MS);
  const stillPending = transaction !== null && transaction.status === 'pending';
  if (stillPending && now < hardLimit) {
    const extended = new Date(Math.min(now.getTime() + PENDING_EXTENSION_MS, hardLimit.getTime()));
    const updated = await extendPaymentWindow(order._id, order.reservationExpiresAt, extended);
    if (updated) {
      await extendHolds(order._id, extended);
      console.log(`[reservations] extended hold for pending payment on order ${id}`);
    }
    return 'done';
  }

  const expired = await expireUnpaidOrder(order._id, now);
  if (expired) {
    await finishRelease(expired._id);
    console.log(`[reservations] released expired hold for order ${id}`);
  }
  return 'done';
}

/**
 * Recovers one order through the state machine only (T4, T6/T8/T9/T14, T11,
 * T12, T13). Every step restates the expected state, so a step that lost a race
 * changes nothing and the order is left to whoever won.
 */
export async function recoverOrder(order: StoredOrder, now: Date): Promise<RecoveryOutcome> {
  const id = order._id.toString();
  const expired = order.reservationExpiresAt.getTime() <= now.getTime();
  let outcome: RecoveryOutcome = 'done';

  switch (order.stockState) {
    case 'reserving':
      if (expired) {
        const claimed = await claimExpiredPlacement(order._id, now);
        if (claimed) {
          await finishRelease(claimed._id);
          console.log(`[reservations] released incomplete placement for order ${id}`);
        }
      }
      break;
    case 'reserved':
      if (expired) {
        outcome = await recoverExpiredPayment(order, now);
      }
      break;
    case 'committing':
      await finishCommit(order._id);
      console.log(`[reservations] finished commit for order ${id}`);
      break;
    case 'releasing':
      await finishRelease(order._id);
      console.log(`[reservations] finished release for order ${id}`);
      break;
    case 'committed':
    case 'released':
      break;
  }

  if (order.cartState === 'pending') {
    await finishCartReconcile(order);
    console.log(`[reservations] reconciled cart for order ${id}`);
  }
  return outcome;
}

/** Recovers this customer's orders now, so a returning customer never waits for the timer. */
export async function recoverCustomerOrders(userId: string, now: Date): Promise<void> {
  const handled = new Set<string>();
  for (const category of RECOVERY_CATEGORIES) {
    const orders = await findRecoveryCandidates(category, {
      now,
      userId,
      limit: RECOVERY_BATCH_SIZE,
    });
    for (const order of orders) {
      const id = order._id.toString();
      if (!handled.has(id)) {
        handled.add(id);
        await recoverOrder(order, now);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------

/**
 * Before a new checkout reads the cart: any of this customer's earlier online
 * orders still waiting for payment is verified. If it was paid, it is confirmed
 * and this checkout stops (`409` with that order's id). A successful payment
 * for the wrong amount or currency is flagged for a refund (the order is
 * cancelled). Otherwise it is cancelled and its stock and cart holds are released.
 */
async function settlePendingPayments(userId: string): Promise<void> {
  const pending = await Order.find({
    user: new Types.ObjectId(userId),
    paymentMethod: 'flutterwave',
    stockState: 'reserved',
    paymentStatus: 'pending',
  }).lean<StoredOrder[]>();

  for (const order of pending) {
    const txRef = order.payment?.txRef;
    const transaction = txRef ? await verifyTransactionByReference(txRef) : null;
    const check = transaction ? checkPayment(transaction, order) : null;
    if (transaction && check && check.result !== 'not-successful') {
      const resolved = await applySuccessfulPayment(order, transaction, check);
      if (resolved.paymentStatus === 'paid') {
        throw new HttpError(409, PREVIOUS_PAYMENT_WENT_THROUGH, undefined, {
          orderId: resolved._id.toString(),
        });
      }
      // A mismatched payment was flagged for a refund and the order cancelled; carry on.
      continue;
    }
    await cancelFailedPayment(order);
  }
}

/** The idempotent answer for a repeated submit with the same checkout key. */
async function existingPlacementResult(
  userId: string,
  checkoutKey: string,
): Promise<PlaceOrderResult | null> {
  const existing = await Order.findOne({ user: new Types.ObjectId(userId), checkoutKey })
    .select('+payment.checkoutLink')
    .lean<StoredOrder>();
  if (!existing) {
    return null;
  }
  if (!existing.placedAt) {
    throw new HttpError(
      409,
      existing.stockState === 'reserving' ? CHECKOUT_IN_PROGRESS : CHECKOUT_TRY_AGAIN,
    );
  }
  const link = existing.payment?.checkoutLink;
  const awaitingPayment =
    existing.paymentMethod === 'flutterwave' &&
    existing.stockState === 'reserved' &&
    existing.paymentStatus === 'pending';
  return {
    order: toOrderView(existing),
    ...(awaitingPayment && link ? { payment: { checkoutUrl: link } } : {}),
  };
}

/** Aborts a placement (T3) and releases whatever it reserved (T12). */
async function abortAndRelease(orderId: Types.ObjectId): Promise<void> {
  await abortPlacement(orderId);
  await finishRelease(orderId);
}

interface OrderLine {
  item: CartItem;
  product: Types.ObjectId;
}

async function createOrderIntent(
  user: PublicUser,
  input: PlaceOrderInput,
  lines: OrderLine[],
  subtotal: number,
  now: Date,
): Promise<Types.ObjectId> {
  try {
    const order = await Order.create({
      user: new Types.ObjectId(user.id),
      checkoutKey: input.checkoutKey,
      items: lines.map(({ item, product }) => ({
        product,
        name: item.product?.name ?? '',
        slug: item.product?.slug ?? '',
        ...(item.product?.imageUrl ? { imageUrl: item.product.imageUrl } : {}),
        size: item.size,
        quantity: item.quantity,
        unitPrice: item.unitPrice ?? 0,
        lineTotal: item.lineTotal,
      })),
      shippingAddress: input.shippingAddress,
      subtotal,
      deliveryFee: 0,
      total: subtotal,
      currency: STORE_CURRENCY_CODE,
      paymentMethod: input.paymentMethod,
      paymentStatus: 'pending',
      status: 'pending',
      stockState: 'reserving',
      cartState: 'none',
      reservationExpiresAt: new Date(now.getTime() + PLACEMENT_LEASE_MS),
      placedAt: null,
    });
    return order._id;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, CHECKOUT_IN_PROGRESS);
    }
    throw error;
  }
}

/** Starts the Flutterwave payment for a placed order; on failure cancels it (T5, T12). */
async function startOnlinePayment(
  user: PublicUser,
  order: StoredOrder,
  input: PlaceOrderInput,
): Promise<PlaceOrderResult> {
  const config = getFlutterwaveConfig();
  const orderId = order._id.toString();
  let link: string;
  try {
    link = await createPaymentLink({
      txRef: order.payment?.txRef ?? txRefFor(order._id),
      amountKobo: order.total,
      redirectUrl: `${config.clientUrl}/checkout/confirmation/${orderId}`,
      customer: {
        email: user.email,
        name: input.shippingAddress.fullName,
        phoneNumber: input.shippingAddress.phone,
      },
      description: `Kicks order #${orderNumber(order._id)}`,
      orderId,
      sessionMinutes: config.paymentWindowMinutes,
    });
  } catch (error) {
    if (!(error instanceof HttpError)) {
      console.error(`[payments] could not create a payment link for order ${orderId}`, error);
    }
    const cancelled = await cancelUnstartedPayment(order._id);
    if (cancelled) {
      await finishRelease(cancelled._id);
    }
    throw new HttpError(502, PAYMENT_NOT_STARTED);
  }

  // Not a state field: the link is kept server-side only, to disable it on cancellation.
  await Order.updateOne({ _id: order._id }, { $set: { 'payment.checkoutLink': link } });
  return { order: toOrderView(order), payment: { checkoutUrl: link } };
}

/**
 * Places an order from the customer's server-side cart (plans/feat/checkout.md,
 * step 3). Stock is reserved atomically line by line, each hold recorded in the
 * same update; the ordered cart quantities are then locked (C1), and placement
 * completes with T1 (COD) or T2 (Flutterwave). Returns the result and whether a
 * new order was created (false for a repeated submit with the same key).
 */
export async function placeOrder(
  user: PublicUser,
  input: PlaceOrderInput,
): Promise<{ result: PlaceOrderResult; created: boolean }> {
  const existing = await existingPlacementResult(user.id, input.checkoutKey);
  if (existing) {
    return { result: existing, created: false };
  }

  const startedAt = new Date();
  const lease = await acquireCheckoutLease(user.id, startedAt);
  if (lease === 'no-cart') {
    throw new HttpError(409, CART_EMPTY);
  }
  if (lease === 'locked') {
    throw new HttpError(409, CHECKOUT_IN_PROGRESS);
  }

  try {
    await recoverCustomerOrders(user.id, startedAt);
    await settlePendingPayments(user.id);

    const cart = await getCart(user.id);
    if (cart.items.length === 0) {
      throw new HttpError(409, CART_EMPTY);
    }
    if (cart.hasIssues) {
      throw new HttpError(409, CART_HAS_ISSUES);
    }
    if (cart.items.some((item) => item.heldQuantity > 0)) {
      throw new HttpError(409, CHECKOUT_IN_PROGRESS);
    }
    // The subtotal is the server-computed order total (delivery is free). Refuse
    // before any order is created or stock is reserved.
    if (input.paymentMethod === 'flutterwave' && cart.subtotal === 0) {
      throw new HttpError(409, ZERO_TOTAL_NEEDS_COD);
    }

    const lines: OrderLine[] = cart.items.map((item) => ({
      item,
      product: new Types.ObjectId(item.productId),
    }));
    const now = new Date();
    const orderId = await createOrderIntent(user, input, lines, cart.subtotal, now);
    const holdExpiresAt = new Date(now.getTime() + PLACEMENT_LEASE_MS);

    for (const { item, product } of lines) {
      const reserved = await reserveLine(
        orderId,
        { product, size: item.size, quantity: item.quantity },
        holdExpiresAt,
      );
      if (!reserved) {
        await abortAndRelease(orderId);
        throw new HttpError(
          409,
          notEnoughStockMessage(item.product?.name ?? 'this shoe', item.size),
        );
      }
    }

    const held = await holdCartLines(
      user.id,
      orderId,
      lines.map(({ item, product }) => ({ product, size: item.size, quantity: item.quantity })),
    );
    if (!held) {
      await abortAndRelease(orderId);
      throw new HttpError(409, CART_CHANGED);
    }

    const placedAt = new Date();
    if (input.paymentMethod === 'cod') {
      const placed = await completeCodPlacement(orderId, placedAt);
      if (!placed) {
        await finishRelease(orderId);
        throw new HttpError(409, CHECKOUT_TOO_SLOW);
      }
      await finishCommit(orderId);
      await finishCartReconcile(placed);
      return { result: { order: toOrderView(await reloadOrder(orderId)) }, created: true };
    }

    const config = getFlutterwaveConfig();
    const paymentExpiresAt = new Date(placedAt.getTime() + config.paymentWindowMinutes * 60 * 1000);
    const placed = await completeOnlinePlacement(
      orderId,
      placedAt,
      txRefFor(orderId),
      paymentExpiresAt,
    );
    if (!placed) {
      await finishRelease(orderId);
      throw new HttpError(409, CHECKOUT_TOO_SLOW);
    }
    await extendHolds(orderId, paymentExpiresAt);
    return { result: await startOnlinePayment(user, placed, input), created: true };
  } finally {
    await releaseCheckoutLease(user.id, lease);
  }
}

/**
 * POST /api/orders/:orderId/payment/verify: the customer is back from
 * Flutterwave. The redirect values are only hints; the payment is verified with
 * Flutterwave. If Flutterwave can't be reached, the order is returned as it is
 * (shown as "processing") and the webhook or the sweeper resolves it.
 */
export async function verifyOrderPayment(
  userId: string,
  orderId: unknown,
  input: VerifyPaymentInput,
): Promise<OrderView> {
  const order = await findOwnedPlacedOrder(userId, orderId);
  const txRef = order.payment?.txRef;
  const unresolved =
    order.paymentMethod === 'flutterwave' &&
    txRef &&
    !order.payment?.transactionId &&
    (order.paymentStatus === 'pending' || order.paymentStatus === 'failed');

  if (unresolved) {
    try {
      await confirmFlutterwavePayment({
        transactionId: input.transactionId,
        txRef,
        redirectStatus: input.redirectStatus,
      });
      await recoverCustomerOrders(userId, new Date());
    } catch (error) {
      if (!(error instanceof HttpError)) {
        throw error;
      }
      // Flutterwave unreachable: already logged; show the order as it stands.
    }
  }
  return toOrderView(await reloadOrder(order._id));
}
