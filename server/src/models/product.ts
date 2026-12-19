/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose declares SchemaTypeOptions as a class, but plain-object path
 * definitions are its documented schema syntax and are fully type-checked. */
import { model, Schema, type InferSchemaType } from 'mongoose';

import { PRODUCT_CATEGORIES } from '@kicks/shared';

/** A size variant: an EU size and how many pairs are in stock. */
const variantSchema = new Schema(
  {
    size: { type: Number, required: true, min: 1 },
    stock: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'Stock must be a whole number' },
    },
  },
  { _id: false },
);

/**
 * A stock hold taken by an order at checkout. It is pushed in the same atomic
 * update that decrements `variants[].stock`, so stock is never taken without a
 * record of which order holds it and until when. Stock itself lives only in
 * `variants[].stock`; these records are the audit trail used to release or
 * commit holds exactly once (services/stock-service.ts).
 */
const reservationSchema = new Schema(
  {
    order: { type: Schema.Types.ObjectId, ref: 'Order', required: true },
    size: { type: Number, required: true, min: 1 },
    quantity: { type: Number, required: true, min: 1 },
    /** When the hold lapses; used by the reservation sweeper to find forgotten holds. */
    expiresAt: { type: Date, required: true },
  },
  { _id: false },
);

const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true },
    description: { type: String, trim: true, default: '' },
    category: { type: String, enum: PRODUCT_CATEGORIES, required: true },
    /** Price in kobo (docs: store currency minor unit). */
    price: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isInteger, message: 'Price must be a whole number of kobo' },
    },
    /** A local path under client/public, e.g. `/images/products/ikoyi-low.jpg`. */
    imageUrl: { type: String, trim: true },
    /** Extra local photos shown after `imageUrl` on the detail page. */
    images: { type: [{ type: String, trim: true }], default: [] },
    variants: { type: [variantSchema], default: [] },
    /** Checkout holds. Never sent in any response; admin stock edits must leave it alone. */
    reservations: { type: [reservationSchema], default: [] },
    /**
     * Archived products are hidden from the storefront and can't be bought, but
     * the document stays so order history and restoring keep working. Documents
     * written before this field existed have no value: read them as active, and
     * filter storefront queries with `archived: { $ne: true }`.
     */
    archived: { type: Boolean, default: false },
    /** When the product was last archived; cleared on restore. */
    archivedAt: { type: Date },
    /**
     * Moves only with admin writes (edit, archive, restore). The admin edit is a
     * compare-and-set on this and on each size's stock, so it never overwrites a
     * concurrent admin edit or a checkout stock change. Stock-service never
     * changes it. A missing value (older documents) means 0.
     */
    revision: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'Revision must be a whole number' },
    },
  },
  { strict: true, timestamps: true },
);

productSchema.index({ slug: 1 }, { unique: true });
// Category filter with price sort; also serves the category filter alone.
productSchema.index({ category: 1, price: 1 });
// Default "newest" sort.
productSchema.index({ createdAt: -1 });
// The reservation sweeper's safety net for expired holds.
productSchema.index({ 'reservations.expiresAt': 1 });
// Finding every product an order holds stock on.
productSchema.index({ 'reservations.order': 1 });
// The admin product table: active or archived, most recently changed first.
productSchema.index({ archived: 1, updatedAt: -1 });

export type ProductFields = InferSchemaType<typeof productSchema>;

export const Product = model('Product', productSchema);
