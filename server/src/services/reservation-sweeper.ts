import { Types } from 'mongoose';

import { Order } from '../models/order.js';
import {
  findRecoveryCandidates,
  RECOVERY_BATCH_SIZE,
  RECOVERY_CATEGORIES,
  recoverCustomerOrders,
  recoverOrder,
  type RecoveryOutcome,
} from './order-service.js';
import { getFlutterwaveConfig } from './payment-config.js';
import { dropHoldRecord, findOrphanedExpiredHolds, releaseHold } from './stock-service.js';

/**
 * The reservation sweeper (plans/feat/checkout.md, step 8). It finds and
 * resolves expired stock holds and work a crash left unfinished. It acts only
 * through the order state machine, so it is safe to run repeatedly and on more
 * than one server at once. Logs carry order IDs and actions, never customer data.
 *
 * Starvation guards:
 * - each recovery category has its own query and batch, oldest hold first, so
 *   orders stuck in one category never hold up another;
 * - an order that could not progress (Flutterwave unreachable, or an error) is
 *   skipped for a short backoff, so the next orders in its category get their turn;
 * - after several consecutive deferrals among expired payments, the rest of
 *   that category waits for the next sweep instead of timing out one by one;
 * - the product-hold safety net only fetches holds no order pass owns.
 */

/** How long an order that could not progress is skipped by the scheduled sweep. */
const DEFERRAL_BACKOFF_MS = 5 * 60 * 1000;
/** At most this many deferred orders are tracked (oldest dropped first). */
const MAX_TRACKED_DEFERRALS = 500;
/** Consecutive deferrals among expired payments that end that category for this sweep. */
const PROVIDER_FAILURE_STREAK_LIMIT = 3;

let timer: NodeJS.Timeout | null = null;
let running = false;
/** Order ID → when it may be retried. In memory, per server: losing it only means an earlier retry. */
const deferredUntil = new Map<string, number>();

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
}

function defer(orderId: string, now: Date): void {
  deferredUntil.delete(orderId);
  deferredUntil.set(orderId, now.getTime() + DEFERRAL_BACKOFF_MS);
  while (deferredUntil.size > MAX_TRACKED_DEFERRALS) {
    const oldest = deferredUntil.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    deferredUntil.delete(oldest);
  }
}

/** Orders still inside their backoff; expired entries are dropped. */
function currentlyDeferred(now: Date): Types.ObjectId[] {
  const ids: Types.ObjectId[] = [];
  for (const [id, until] of deferredUntil) {
    if (until <= now.getTime()) {
      deferredUntil.delete(id);
    } else {
      ids.push(new Types.ObjectId(id));
    }
  }
  return ids;
}

/** One category: one batch, oldest first, skipping orders in backoff. */
async function sweepCategory(
  category: (typeof RECOVERY_CATEGORIES)[number],
  now: Date,
): Promise<void> {
  const orders = await findRecoveryCandidates(category, {
    now,
    limit: RECOVERY_BATCH_SIZE,
    excludeIds: currentlyDeferred(now),
  });

  let streak = 0;
  for (const order of orders) {
    const id = order._id.toString();
    let outcome: RecoveryOutcome;
    try {
      outcome = await recoverOrder(order, now);
    } catch (error) {
      console.error(`[reservations] recovery failed for order ${id}: ${describe(error)}`);
      outcome = 'deferred';
    }

    if (outcome === 'done') {
      deferredUntil.delete(id);
      streak = 0;
      continue;
    }
    defer(id, now);
    streak += 1;
    if (category === 'expired-payment' && streak >= PROVIDER_FAILURE_STREAK_LIMIT) {
      console.warn(
        '[reservations] payment provider unavailable; remaining expired payments wait for the next sweep',
      );
      return;
    }
  }
}

/**
 * The safety net: expired product holds whose order is not `reserving` or
 * `reserved` (or is missing). The order state is read again before acting.
 * Holds of sold orders are dropped (stock stays taken); holds of released or
 * missing orders are released.
 */
async function sweepOrphanedHolds(now: Date): Promise<void> {
  const holds = await findOrphanedExpiredHolds(
    now,
    RECOVERY_BATCH_SIZE,
    Order.collection.collectionName,
  );
  for (const { productId, hold } of holds) {
    const order = await Order.findById(hold.order)
      .select('stockState')
      .lean<{ _id: Types.ObjectId; stockState: string }>();
    const state = order?.stockState;
    if (state === 'reserving' || state === 'reserved') {
      continue;
    }
    if (state === 'committing' || state === 'committed') {
      await dropHoldRecord(productId, hold);
    } else {
      await releaseHold(productId, hold);
      console.log(
        `[reservations] released orphaned hold for order ${hold.order.toString()} on product ${productId.toString()}`,
      );
    }
  }
}

/**
 * One sweep. With `userId`, only that customer's orders are recovered (used at
 * checkout and on the confirmation page), without backoff. Without it, every
 * category is swept, then the product-hold safety net. A failure in one place
 * is logged and the sweep goes on.
 */
export async function sweepExpiredReservations(
  options: { now?: Date; userId?: string } = {},
): Promise<void> {
  const now = options.now ?? new Date();
  if (options.userId) {
    await recoverCustomerOrders(options.userId, now);
    return;
  }

  for (const category of RECOVERY_CATEGORIES) {
    try {
      await sweepCategory(category, now);
    } catch (error) {
      console.error(`[reservations] ${category} sweep failed: ${describe(error)}`);
    }
  }

  try {
    await sweepOrphanedHolds(now);
  } catch (error) {
    console.error(`[reservations] product hold sweep failed: ${describe(error)}`);
  }
}

async function runScheduledSweep(): Promise<void> {
  if (running) {
    return;
  }
  running = true;
  try {
    await sweepExpiredReservations();
  } catch (error) {
    console.error(`[reservations] sweep failed: ${describe(error)}`);
  } finally {
    running = false;
  }
}

/** Runs the sweeper every RESERVATION_SWEEP_INTERVAL_SECONDS. The timer never keeps the process alive. */
export function startReservationSweeper(): void {
  if (timer) {
    return;
  }
  const { sweepIntervalSeconds } = getFlutterwaveConfig();
  timer = setInterval(() => {
    void runScheduledSweep();
  }, sweepIntervalSeconds * 1000);
  timer.unref();
}

/** Stops the scheduled sweeps, for example on shutdown. */
export function stopReservationSweeper(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
