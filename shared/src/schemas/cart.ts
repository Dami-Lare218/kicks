import { z } from 'zod';

/** The most pairs of one size a cart line can hold. */
export const MAX_LINE_QUANTITY = 10;

/** The most lines (product and size pairs) one cart can hold. */
export const MAX_CART_LINES = 20;

/** The largest EU size the cart accepts. Admin size variants use the same limit. */
export const MAX_SIZE = 60;

/** A MongoDB ObjectId as a 24-character hex string. */
export const objectIdSchema = z
  .string()
  .regex(/^[a-f0-9]{24}$/i, { error: 'Choose a valid product' });

const sizeSchema = z
  .int({ error: 'Choose a valid size' })
  .min(1, { error: 'Choose a valid size' })
  .max(MAX_SIZE, { error: 'Choose a valid size' });

const quantitySchema = z
  .int({ error: 'Quantity must be a whole number' })
  .min(1, { error: 'Quantity must be at least 1' })
  .max(MAX_LINE_QUANTITY, {
    error: `You can have up to ${MAX_LINE_QUANTITY} pairs of one size`,
  });

/** Body of `POST /api/cart/items`: one product in one size. */
export const addCartItemSchema = z.object({
  productId: objectIdSchema,
  size: sizeSchema,
  quantity: quantitySchema.default(1),
});

export type AddCartItemInput = z.infer<typeof addCartItemSchema>;

/** Body of `PATCH /api/cart/items/:productId/:size`: the new quantity. */
export const updateCartItemSchema = z.object({
  quantity: quantitySchema,
});

export type UpdateCartItemInput = z.infer<typeof updateCartItemSchema>;

/**
 * The `:productId/:size` path params that identify a cart line. Params arrive
 * as strings, so the size must be a plain whole number before it is converted.
 */
export const cartItemKeySchema = z.object({
  productId: objectIdSchema,
  size: z
    .string()
    .regex(/^\d{1,3}$/)
    .transform(Number)
    .pipe(sizeSchema),
});

export type CartItemKey = z.infer<typeof cartItemKeySchema>;

/**
 * Whether a cart line can be bought as it is:
 * - `available`: in stock for the quantity held;
 * - `exceeds-stock`: some stock is left, but less than the quantity held;
 * - `sold-out`: the size has no stock left;
 * - `unavailable`: the product or the size no longer exists.
 */
export const CART_ITEM_STATUSES = [
  'available',
  'exceeds-stock',
  'sold-out',
  'unavailable',
] as const;

export type CartItemStatus = (typeof CART_ITEM_STATUSES)[number];

/** The product details a cart line shows. `null` once the product is deleted. */
export interface CartProduct {
  name: string;
  slug: string;
  imageUrl?: string;
}

/** One cart line. Stock counts are never included, only availability. */
export interface CartItem {
  productId: string;
  /** EU shoe size. */
  size: number;
  quantity: number;
  product: CartProduct | null;
  /** The current price in kobo, or `null` once the product is deleted. */
  unitPrice: number | null;
  /** `unitPrice × quantity` in kobo (0 when there is no price). */
  lineTotal: number;
  status: CartItemStatus;
  /** True when one more pair of this size can be added. */
  canIncrease: boolean;
  /** True when 1 to LOW_STOCK_THRESHOLD pairs of this size are left. */
  lowStock: boolean;
  /**
   * Pairs of this line locked by a checkout whose payment is in progress (0
   * when none). They can't be lowered or removed until that checkout ends.
   */
  heldQuantity: number;
  /** The order holding those pairs, or `null`. */
  heldOrderId: string | null;
}

/** The signed-in customer's cart, priced with current product prices. */
export interface Cart {
  items: CartItem[];
  /** Pairs on `available` lines. */
  itemCount: number;
  /** Sum of `available` line totals in kobo. */
  subtotal: number;
  /** True when any line is not `available`. */
  hasIssues: boolean;
}

export interface CartResult {
  cart: Cart;
}
