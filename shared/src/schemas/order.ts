import { z } from 'zod';

import type { PaymentMethod, ShippingAddress } from './checkout.js';

/** The fixed order statuses (docs/payments.md). Do not add more. */
export const ORDER_STATUSES = [
  'pending',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Payment status, kept separate from the order status:
 * - `pending`: not paid yet (COD until delivery, or an online payment in progress);
 * - `paid`: verified with the payment provider, or marked paid by an admin for COD;
 * - `failed`: the online payment failed, was cancelled or expired;
 * - `refund_pending`: a payment arrived after the order was cancelled and must be refunded;
 * - `refunded`: that refund was made.
 */
export const PAYMENT_STATUSES = [
  'pending',
  'paid',
  'failed',
  'refund_pending',
  'refunded',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/**
 * Why a payment was flagged for a refund instead of paying its order:
 * - `late-payment`: it arrived after the order was cancelled and its stock released;
 * - `amount-mismatch`: Flutterwave reported success, but for less than the order total;
 * - `currency-mismatch`: Flutterwave reported success, but not in naira.
 * In every case the order stays cancelled and is never fulfilled.
 */
export const PAYMENT_ISSUE_REASONS = [
  'late-payment',
  'amount-mismatch',
  'currency-mismatch',
] as const;

export type PaymentIssueReason = (typeof PAYMENT_ISSUE_REASONS)[number];

/** An order ID as used in `/api/orders/:orderId`: a 24-character hex ObjectId. */
export const orderIdSchema = z.string().regex(/^[a-f0-9]{24}$/i);

/** One ordered line, with the name and price copied at the time of the order. */
export interface OrderItem {
  productId: string;
  name: string;
  slug: string;
  imageUrl?: string;
  /** EU shoe size. */
  size: number;
  quantity: number;
  /** Price per pair in kobo when the order was placed. */
  unitPrice: number;
  /** `unitPrice × quantity` in kobo. */
  lineTotal: number;
}

/** A placed order as the customer sees it. No internal payment IDs except the reference. */
export interface Order {
  id: string;
  /** A short, human-friendly order number. */
  number: string;
  items: OrderItem[];
  shippingAddress: ShippingAddress;
  /** Kobo. */
  subtotal: number;
  /** Kobo. */
  deliveryFee: number;
  /** Kobo. */
  total: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  /** The Flutterwave transaction reference, for online payments. */
  paymentReference: string | null;
  /** Why the payment needs a refund (with `paymentStatus` `refund_pending` or `refunded`), else `null`. */
  paymentIssue: PaymentIssueReason | null;
  /** ISO date. */
  placedAt: string;
}

export interface OrderResult {
  order: Order;
}

/** The most orders `GET /api/orders` returns, newest first. */
export const MAX_ORDER_LIST = 50;

/**
 * One row of the customer's order list: the `Order` fields a list needs, without
 * the address or item lines (open the order for those).
 */
export type OrderSummary = Pick<
  Order,
  'id' | 'number' | 'placedAt' | 'total' | 'currency' | 'paymentMethod' | 'paymentStatus' | 'status'
> & {
  /** Pairs across all lines (the sum of item quantities). */
  itemCount: number;
};

/** `GET /api/orders`: the signed-in customer's placed orders, newest first. */
export interface OrderListResult {
  orders: OrderSummary[];
}

/** `POST /api/orders`: the order, plus where to pay for a Flutterwave order. */
export interface PlaceOrderResult {
  order: Order;
  payment?: { checkoutUrl: string };
}
