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
  },
  { strict: true, timestamps: true },
);

productSchema.index({ slug: 1 }, { unique: true });
// Category filter with price sort; also serves the category filter alone.
productSchema.index({ category: 1, price: 1 });
// Default "newest" sort.
productSchema.index({ createdAt: -1 });

export type ProductFields = InferSchemaType<typeof productSchema>;

export const Product = model('Product', productSchema);
