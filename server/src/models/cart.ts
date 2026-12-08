/* eslint-disable @typescript-eslint/no-unsafe-class-instance-assignment --
 * Mongoose declares SchemaTypeOptions as a class, but plain-object path
 * definitions are its documented schema syntax and are fully type-checked. */
import { model, Schema, type InferSchemaType } from 'mongoose';

import { MAX_LINE_QUANTITY } from '@kicks/shared';

/**
 * One cart line: a product in one EU size. A product and size pair appears at
 * most once per cart. No price is stored: totals always use the current price.
 */
const cartItemSchema = new Schema(
  {
    product: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    size: { type: Number, required: true, min: 1 },
    quantity: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_LINE_QUANTITY,
      validate: { validator: Number.isInteger, message: 'Quantity must be a whole number' },
    },
  },
  { _id: false },
);

const cartSchema = new Schema(
  {
    /** The owner: always the authenticated user, never a client-supplied ID. */
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [cartItemSchema], default: [] },
  },
  { strict: true, timestamps: true },
);

// One cart per user, found by its owner.
cartSchema.index({ user: 1 }, { unique: true });

export type CartFields = InferSchemaType<typeof cartSchema>;

export const Cart = model('Cart', cartSchema);
