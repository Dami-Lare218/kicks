import { z } from 'zod';

export const PRODUCT_CATEGORIES = ['running', 'lifestyle', 'basketball', 'training'] as const;

export const productCategorySchema = z.enum(PRODUCT_CATEGORIES);

export type ProductCategory = z.infer<typeof productCategorySchema>;

export interface ProductSummary {
  id: string;
  name: string;
  slug: string;
  /** Price in the store currency's minor unit (kobo). */
  price: number;
  category: ProductCategory;
  imageUrl?: string;
}
