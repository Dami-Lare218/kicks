import { z } from 'zod';

export const PRODUCT_CATEGORIES = ['running', 'lifestyle', 'basketball', 'training'] as const;

export const productCategorySchema = z.enum(PRODUCT_CATEGORIES);

export type ProductCategory = z.infer<typeof productCategorySchema>;

/** Catalogue sort orders. `newest` is the default. */
export const PRODUCT_SORTS = ['newest', 'price-asc', 'price-desc'] as const;

export const productSortSchema = z.enum(PRODUCT_SORTS);

export type ProductSort = z.infer<typeof productSortSchema>;

/**
 * Query for `GET /api/products`. Only known categories and sorts are accepted
 * (a repeated key arrives as an array and is rejected), and unknown keys are stripped.
 */
export const productListQuerySchema = z.object({
  category: productCategorySchema.optional(),
  sort: productSortSchema.default('newest'),
});

export type ProductListQuery = z.infer<typeof productListQuerySchema>;

/** The public view of a size variant: whether it is in stock, never the stock count. */
export interface ProductSize {
  /** EU shoe size. */
  size: number;
  inStock: boolean;
}

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  /** Price in the store currency's minor unit (kobo). */
  price: number;
  category: ProductCategory;
  imageUrl?: string;
  /** Sizes in ascending order. */
  sizes: ProductSize[];
}

export interface ProductListResult {
  products: ProductSummary[];
}

/**
 * A product slug as used in `/products/:slug`: lowercase letters and digits in
 * words joined by single hyphens, at most 100 characters.
 */
export const productSlugSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

/** A size with at least 1 and at most this many pairs left is shown as low stock. */
export const LOW_STOCK_THRESHOLD = 3;

/** The detail view of a size: availability and a low-stock hint, never the stock count. */
export interface ProductDetailSize extends ProductSize {
  /** True when 1 to LOW_STOCK_THRESHOLD pairs are left. */
  lowStock: boolean;
}

/** The public product detail returned by `GET /api/products/:slug`. */
export interface ProductDetail {
  id: string;
  name: string;
  slug: string;
  /** Price in the store currency's minor unit (kobo). */
  price: number;
  category: ProductCategory;
  description: string;
  /** Local image paths, main photo first. May be empty. */
  images: string[];
  /** Sizes in ascending order. */
  sizes: ProductDetailSize[];
}

export interface ProductDetailResult {
  product: ProductDetail;
}
