import { describe, expect, it } from '@jest/globals';

import { ORDER_STATUSES, PAYMENT_METHODS, PAYMENT_STATUSES } from '@kicks/shared';

import {
  formatOrderDate,
  orderPath,
  ORDERS_PATH,
  orderStatusLabel,
  pairsLabel,
  paymentMethodLabel,
  paymentStatusLabel,
} from './order-labels';

describe('orderStatusLabel', () => {
  it('has a label and tone for every order status', () => {
    for (const status of ORDER_STATUSES) {
      const { label, tone } = orderStatusLabel(status);
      expect(label).not.toBe('');
      expect(['done', 'progress', 'closed']).toContain(tone);
    }
  });

  it('marks paid and delivered as done, in-flight states as progress, cancelled as closed', () => {
    expect(orderStatusLabel('paid')).toEqual({ label: 'Paid', tone: 'done' });
    expect(orderStatusLabel('delivered')).toEqual({ label: 'Delivered', tone: 'done' });
    expect(orderStatusLabel('pending')).toEqual({ label: 'Pending', tone: 'progress' });
    expect(orderStatusLabel('processing')).toEqual({ label: 'Processing', tone: 'progress' });
    expect(orderStatusLabel('shipped')).toEqual({ label: 'Shipped', tone: 'progress' });
    expect(orderStatusLabel('cancelled')).toEqual({ label: 'Cancelled', tone: 'closed' });
  });
});

describe('paymentStatusLabel', () => {
  it('has a label and tone for every payment status and method', () => {
    for (const status of PAYMENT_STATUSES) {
      for (const method of PAYMENT_METHODS) {
        const { label, tone } = paymentStatusLabel(status, method);
        expect(label).not.toBe('');
        expect(['done', 'progress', 'closed']).toContain(tone);
      }
    }
  });

  it('says an unpaid COD order is paid on delivery, not awaiting payment', () => {
    expect(paymentStatusLabel('pending', 'cod')).toEqual({
      label: 'Pay on delivery',
      tone: 'progress',
    });
  });

  it('says an unpaid online order is awaiting payment', () => {
    expect(paymentStatusLabel('pending', 'flutterwave')).toEqual({
      label: 'Awaiting payment',
      tone: 'progress',
    });
  });

  it('marks paid as done and failed or refund states as closed', () => {
    expect(paymentStatusLabel('paid', 'flutterwave')).toEqual({ label: 'Paid', tone: 'done' });
    expect(paymentStatusLabel('failed', 'flutterwave')).toEqual({
      label: 'Payment failed',
      tone: 'closed',
    });
    expect(paymentStatusLabel('refund_pending', 'flutterwave')).toEqual({
      label: 'Refund pending',
      tone: 'closed',
    });
    expect(paymentStatusLabel('refunded', 'flutterwave')).toEqual({
      label: 'Refunded',
      tone: 'closed',
    });
  });
});

describe('paymentMethodLabel', () => {
  it('names each payment method in plain words', () => {
    expect(paymentMethodLabel('cod')).toBe('Cash on delivery');
    expect(paymentMethodLabel('flutterwave')).toBe('Online (Flutterwave)');
  });
});

describe('formatOrderDate', () => {
  it('formats an ISO date as day, month name and year', () => {
    expect(formatOrderDate('2026-12-12T12:00:00.000Z')).toBe('12 December 2026');
  });
});

describe('pairsLabel', () => {
  it('uses the singular for one pair and the plural otherwise', () => {
    expect(pairsLabel(1)).toBe('1 pair');
    expect(pairsLabel(3)).toBe('3 pairs');
    expect(pairsLabel(0)).toBe('0 pairs');
  });
});

describe('orderPath', () => {
  it('builds the order page under the orders page', () => {
    expect(ORDERS_PATH).toBe('/account/orders');
    expect(orderPath('64b7f0c2a1b2c3d4e5f60900')).toBe('/account/orders/64b7f0c2a1b2c3d4e5f60900');
  });

  it('encodes an unexpected ID so it cannot change the path', () => {
    expect(orderPath('../cart?x=1')).toBe('/account/orders/..%2Fcart%3Fx%3D1');
  });
});
