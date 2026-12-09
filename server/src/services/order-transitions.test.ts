import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';

import type { PaymentResolution, StoredOrder } from './order-transitions.js';

interface LeanQuery {
  lean: jest.Mock<() => Promise<StoredOrder | null>>;
}

const query: LeanQuery = { lean: jest.fn() };
const findOneAndUpdate =
  jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options: Record<string, unknown>,
    ) => LeanQuery
  >();

jest.unstable_mockModule('../models/order.js', () => ({ Order: { findOneAndUpdate } }));

// Load the code under test only after its dependencies are mocked.
const {
  cancelMismatchedPayment,
  expireUnpaidOrder,
  flagPaymentForRefund,
  markPaid,
  markPaymentFailed,
} = await import('./order-transitions.js');

const ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60900');
const NOW = new Date('2026-12-09T10:00:00.000Z');
const TRANSACTION_ID = '4815162';

function resolution(reason: PaymentResolution['reason']): PaymentResolution {
  return {
    reason,
    flaggedAt: NOW,
    receivedAmountKobo: 5_000_000,
    receivedCurrency: 'NGN',
    expectedAmountKobo: 8_500_000,
  };
}

function call(): {
  filter: Record<string, unknown>;
  update: Record<string, unknown>;
  options: Record<string, unknown>;
} {
  const [filter, update, options] = findOneAndUpdate.mock.calls[0] ?? [];
  return { filter: filter ?? {}, update: update ?? {}, options: options ?? {} };
}

/** The `$set` of the single transition call. */
function setFields(): Record<string, unknown> {
  return (call().update.$set ?? {}) as Record<string, unknown>;
}

beforeEach(() => {
  query.lean.mockReset();
  query.lean.mockResolvedValue(null);
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockReturnValue(query);
});

describe('order state machine', () => {
  it('applies each transition as one conditional update returning the updated order', async () => {
    await markPaid(ORDER_ID, TRANSACTION_ID, NOW);

    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(call().options).toEqual({ returnDocument: 'after', runValidators: true });
  });

  it('returns null when the expected state no longer holds', async () => {
    await expect(markPaid(ORDER_ID, TRANSACTION_ID, NOW)).resolves.toBeNull();
  });

  it('T6 pays only an order whose stock is held and whose payment is pending', async () => {
    await markPaid(ORDER_ID, TRANSACTION_ID, NOW);

    expect(call().filter).toEqual({
      _id: ORDER_ID,
      stockState: 'reserved',
      paymentStatus: 'pending',
    });
    expect(setFields()).toEqual({
      stockState: 'committing',
      paymentStatus: 'paid',
      status: 'paid',
      cartState: 'pending',
      'payment.transactionId': TRANSACTION_ID,
      'payment.verifiedAt': NOW,
    });
  });

  it('T7 cancels with the same guard as T6, so only one of them can win', async () => {
    await markPaymentFailed(ORDER_ID);

    expect(call().filter).toEqual({
      _id: ORDER_ID,
      stockState: 'reserved',
      paymentStatus: 'pending',
    });
    expect(setFields()).toEqual({
      stockState: 'releasing',
      status: 'cancelled',
      paymentStatus: 'failed',
    });
  });

  it('T8 only expires a pending payment whose window has passed', async () => {
    await expireUnpaidOrder(ORDER_ID, NOW);

    expect(call().filter).toEqual({
      _id: ORDER_ID,
      stockState: 'reserved',
      paymentStatus: 'pending',
      reservationExpiresAt: { $lte: NOW },
    });
  });
});

describe('T14: successful payment for the wrong amount or currency', () => {
  it('uses the same guard as T6 and T7, so a mismatch and a payment can never both apply', async () => {
    await cancelMismatchedPayment(ORDER_ID, TRANSACTION_ID, NOW, resolution('amount-mismatch'));

    expect(call().filter).toEqual({
      _id: ORDER_ID,
      stockState: 'reserved',
      paymentStatus: 'pending',
    });
  });

  it('cancels the order, releases its stock and flags the payment for a refund in one update', async () => {
    const audit = resolution('currency-mismatch');

    await cancelMismatchedPayment(ORDER_ID, TRANSACTION_ID, NOW, audit);

    expect(setFields()).toEqual({
      stockState: 'releasing',
      status: 'cancelled',
      paymentStatus: 'refund_pending',
      'payment.transactionId': TRANSACTION_ID,
      'payment.verifiedAt': NOW,
      'payment.resolution': audit,
    });
  });

  it('never marks the order paid or sends its stock towards fulfilment', async () => {
    await cancelMismatchedPayment(ORDER_ID, TRANSACTION_ID, NOW, resolution('amount-mismatch'));

    const set = setFields();
    expect(set.paymentStatus).not.toBe('paid');
    expect(set.status).not.toBe('paid');
    expect(set.stockState).not.toBe('committing');
    expect(set).not.toHaveProperty('cartState');
  });
});

describe('T10: flagging a payment for an order already cancelled', () => {
  it('only flags an order whose stock is released or releasing and has no transaction yet', async () => {
    await flagPaymentForRefund(ORDER_ID, TRANSACTION_ID, NOW, resolution('late-payment'));

    expect(call().filter).toEqual({
      _id: ORDER_ID,
      stockState: { $in: ['releasing', 'released'] },
      paymentStatus: { $in: ['pending', 'failed'] },
      'payment.transactionId': null,
    });
  });

  it.each(['late-payment', 'amount-mismatch', 'currency-mismatch'] as const)(
    'records the %s audit details without reviving the order',
    async (reason) => {
      const audit = resolution(reason);

      await flagPaymentForRefund(ORDER_ID, TRANSACTION_ID, NOW, audit);

      expect(setFields()).toEqual({
        paymentStatus: 'refund_pending',
        'payment.transactionId': TRANSACTION_ID,
        'payment.verifiedAt': NOW,
        'payment.resolution': audit,
      });
    },
  );
});
