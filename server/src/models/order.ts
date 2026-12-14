/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose declares SchemaTypeOptions as a class, but plain-object path
 * definitions are its documented schema syntax and are fully type-checked. */
import { model, Schema, type InferSchemaType } from 'mongoose';

import {
  MAX_LINE_QUANTITY,
  NIGERIAN_STATES,
  ORDER_STATUSES,
  PAYMENT_ISSUE_REASONS,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
} from '@kicks/shared';

/**
 * Where an order's reserved stock is:
 * - `reserving`: placement is taking stock line by line (a 2-minute lease);
 * - `reserved`: stock is held for an online payment in progress;
 * - `committing` / `committed`: the stock is sold (COD placed, or payment verified);
 * - `releasing` / `released`: the order was cancelled and its stock goes back.
 */
export const STOCK_STATES = [
  'reserving',
  'reserved',
  'committing',
  'committed',
  'releasing',
  'released',
] as const;

export type StockState = (typeof STOCK_STATES)[number];

/** Whether the ordered pairs still have to be taken out of the customer's cart. */
export const CART_STATES = ['none', 'pending', 'reconciled'] as const;

export type CartState = (typeof CART_STATES)[number];

/** One ordered line. Name, slug and price are copied, so later product edits never change it. */
const orderItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    imageUrl: { type: String },
    size: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 1, max: MAX_LINE_QUANTITY },
    /** Kobo. */
    unitPrice: { type: Number, required: true, min: 0 },
    /** Kobo. */
    lineTotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const shippingAddressSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, enum: NIGERIAN_STATES, required: true },
  },
  { _id: false },
);

/**
 * Every change to `stockState`, `paymentStatus`, `status` and `cartState` goes
 * through one conditional update in services/order-transitions.ts. Never `save()`
 * an order or set those fields anywhere else.
 */
const orderSchema = new Schema(
  {
    /** The owner: always the authenticated user. */
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    /** The client's per-attempt UUID; unique per user, so a repeated submit finds this order. */
    checkoutKey: { type: String, required: true },
    items: { type: [orderItemSchema], required: true },
    shippingAddress: { type: shippingAddressSchema, required: true },
    /** Kobo. */
    subtotal: { type: Number, required: true, min: 0 },
    /** Kobo. Delivery is free for now. */
    deliveryFee: { type: Number, required: true, min: 0, default: 0 },
    /** Kobo, computed on the server. */
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: 'NGN' },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, required: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, required: true, default: 'pending' },
    status: { type: String, enum: ORDER_STATUSES, required: true, default: 'pending' },
    payment: {
      /** `KICKS-<orderId>`, sent to Flutterwave as `tx_ref`. Never set to null (sparse index). */
      txRef: { type: String },
      /** The verified Flutterwave transaction ID. Never set to null (sparse index). */
      transactionId: { type: String },
      verifiedAt: { type: Date },
      /** The hosted checkout link, kept server-side only to disable it on cancellation. */
      checkoutLink: { type: String, select: false },
      /**
       * Set when a verified payment must be refunded instead of paying the order
       * (a late payment, or a wrong amount or currency). Kept for audit.
       */
      resolution: {
        reason: { type: String, enum: PAYMENT_ISSUE_REASONS },
        flaggedAt: { type: Date },
        resolvedAt: { type: Date },
        /** What Flutterwave reported, converted to kobo (flutterwave-amount.ts). */
        receivedAmountKobo: { type: Number },
        receivedCurrency: { type: String },
        /** The order total the payment was checked against, in kobo. */
        expectedAmountKobo: { type: Number },
      },
    },
    stockState: { type: String, enum: STOCK_STATES, required: true, default: 'reserving' },
    cartState: { type: String, enum: CART_STATES, required: true, default: 'none' },
    /** When the current stock hold lapses (the placement lease, then the payment window). */
    reservationExpiresAt: { type: Date, required: true },
    /** Null until placement completes. Orders without it are never shown to the customer. */
    placedAt: { type: Date, default: null },
  },
  { strict: true, timestamps: true },
);

orderSchema.index({ user: 1, status: 1 });
// The customer's order list: their orders, newest first, ties by ID (GET /api/orders).
// It matches the list's sort exactly, so MongoDB reads the orders in order and stops at the limit.
orderSchema.index({ user: 1, placedAt: -1, _id: -1 });
// A repeated submit with the same key finds the same order instead of creating another.
orderSchema.index({ user: 1, checkoutKey: 1 }, { unique: true });
orderSchema.index({ 'payment.txRef': 1 }, { unique: true, sparse: true });
// One Flutterwave transaction can never pay two orders.
orderSchema.index({ 'payment.transactionId': 1 }, { unique: true, sparse: true });
// The reservation sweeper's expiry query.
orderSchema.index({ stockState: 1, reservationExpiresAt: 1 });
// Cart reconciliation recovery.
orderSchema.index({ cartState: 1, updatedAt: 1 });
// The per-customer check before checkout and cart reads.
orderSchema.index({ user: 1, cartState: 1 });
// Late payments waiting for a manual refund.
orderSchema.index(
  { paymentStatus: 1 },
  { partialFilterExpression: { paymentStatus: 'refund_pending' } },
);

export type OrderFields = InferSchemaType<typeof orderSchema>;

export const Order = model('Order', orderSchema);
