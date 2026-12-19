import { z } from 'zod';

import { MAX_SIZE } from './cart.js';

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

// ---------------------------------------------------------------------------
// Admin product management (plans/feat/admin-products.md). Admin views include
// stock counts; the public types above never do.
// ---------------------------------------------------------------------------

export const PRODUCT_NAME_MAX_LENGTH = 100;
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 2_000;
/** The highest price an admin can set, in kobo (₦10,000,000). */
export const MAX_PRODUCT_PRICE = 1_000_000_000;
/** The most pairs one size can record. */
export const MAX_VARIANT_STOCK = 9_999;
/** The most size variants one product can have. */
export const MAX_PRODUCT_VARIANTS = 20;
/** Extra gallery photos allowed after the main photo. */
export const MAX_EXTRA_PRODUCT_IMAGES = 4;
const IMAGE_URL_MAX_LENGTH = 500;

/** A photo in `client/public/images/products` or `images/categories` (seed and fixture data). */
const LOCAL_IMAGE_PATTERN =
  /^\/images\/(?:products|categories)\/[a-z0-9][a-z0-9-]*\.(?:jpg|png|webp)$/;

/**
 * A photo delivered by Cloudinary. Only the host and the shape are checked here;
 * the server also checks the cloud name and the upload folder.
 */
const CLOUDINARY_IMAGE_PATTERN =
  /^https:\/\/res\.cloudinary\.com\/[a-z0-9_-]+\/image\/upload\/[A-Za-z0-9_\-/.,]+\.(?:jpg|jpeg|png|webp)$/;

/** A product photo: a local path or a Cloudinary URL. Any other host is refused. */
export const productImageUrlSchema = z
  .string()
  .trim()
  .max(IMAGE_URL_MAX_LENGTH, { error: 'Choose a photo uploaded to Kicks' })
  .refine((url) => LOCAL_IMAGE_PATTERN.test(url) || CLOUDINARY_IMAGE_PATTERN.test(url), {
    error: 'Choose a photo uploaded to Kicks',
  });

/** EU size, within the same range the cart accepts. */
const variantSizeSchema = z
  .int({ error: 'Enter a whole EU size' })
  .min(1, { error: `Enter an EU size from 1 to ${MAX_SIZE}` })
  .max(MAX_SIZE, { error: `Enter an EU size from 1 to ${MAX_SIZE}` });

/** Pairs in stock: a whole number, never negative. */
const variantStockSchema = z
  .int({ error: 'Stock must be a whole number' })
  .min(0, { error: "Stock can't be negative" })
  .max(MAX_VARIANT_STOCK, { error: `Stock can be at most ${MAX_VARIANT_STOCK}` });

/** One size variant as an admin enters it. */
export const adminVariantSchema = z.object({
  size: variantSizeSchema,
  stock: variantStockSchema,
});

export type AdminVariantInput = z.infer<typeof adminVariantSchema>;

/** 1 to MAX_PRODUCT_VARIANTS sizes; a repeated size is reported on the repeated row. */
const variantsSchema = z
  .array(adminVariantSchema)
  .min(1, { error: 'Add at least one size' })
  .max(MAX_PRODUCT_VARIANTS, { error: `A product can have at most ${MAX_PRODUCT_VARIANTS} sizes` })
  .superRefine((variants, ctx) => {
    const seen = new Set<number>();
    variants.forEach((variant, index) => {
      if (seen.has(variant.size)) {
        ctx.addIssue({
          code: 'custom',
          message: `EU ${variant.size} is listed more than once`,
          path: [index, 'size'],
          input: variant.size,
        });
      }
      seen.add(variant.size);
    });
  });

/** Price in kobo: a whole number, zero or more. */
const productPriceSchema = z
  .int({ error: 'Price must be a whole number of kobo' })
  .min(0, { error: "Price can't be negative" })
  .max(MAX_PRODUCT_PRICE, { error: 'Price is too high' });

/** The editable product fields, shared by create and update. */
const productDetailsShape = {
  name: z
    .string()
    .trim()
    .min(1, { error: 'Enter a product name' })
    .max(PRODUCT_NAME_MAX_LENGTH, {
      error: `Name must be at most ${PRODUCT_NAME_MAX_LENGTH} characters`,
    }),
  description: z
    .string()
    .trim()
    .max(PRODUCT_DESCRIPTION_MAX_LENGTH, {
      error: `Description must be at most ${PRODUCT_DESCRIPTION_MAX_LENGTH} characters`,
    })
    .default(''),
  category: productCategorySchema,
  price: productPriceSchema,
  imageUrl: productImageUrlSchema.optional(),
  images: z
    .array(productImageUrlSchema)
    .max(MAX_EXTRA_PRODUCT_IMAGES, {
      error: `Add at most ${MAX_EXTRA_PRODUCT_IMAGES} extra photos`,
    })
    .default([]),
  variants: variantsSchema,
};

/** Body of `POST /api/admin/products`. The slug is chosen here and never changes. */
export const adminProductCreateSchema = z.object({
  ...productDetailsShape,
  slug: productSlugSchema,
});

export type AdminProductCreateInput = z.infer<typeof adminProductCreateSchema>;

/**
 * Body of `PUT /api/admin/products/:id`. There is no `slug`: slugs are immutable,
 * and an unknown key is stripped, so a sent slug never reaches the update.
 * `revision` and `expectedVariants` are what the admin loaded; the server only
 * writes if neither changed meanwhile (an atomic compare-and-set).
 */
export const adminProductUpdateSchema = z.object({
  ...productDetailsShape,
  revision: z.int({ error: 'Reload the product and try again' }).min(0, {
    error: 'Reload the product and try again',
  }),
  expectedVariants: z.array(adminVariantSchema).max(MAX_PRODUCT_VARIANTS, {
    error: 'Reload the product and try again',
  }),
});

export type AdminProductUpdateInput = z.infer<typeof adminProductUpdateSchema>;

/** A size variant as an admin sees it: the available stock count. */
export interface AdminProductVariant {
  size: number;
  /** Pairs available to buy (pairs held by checkouts are already taken out). */
  stock: number;
}

/** Pairs of one size held by checkouts whose payment is in progress. */
export interface AdminHeldSize {
  size: number;
  held: number;
}

/** One row of the admin product table. */
export interface AdminProductRow {
  id: string;
  name: string;
  slug: string;
  category: ProductCategory;
  /** Kobo. */
  price: number;
  imageUrl?: string;
  /** Available pairs across every size. */
  totalStock: number;
  sizeCount: number;
  /** How many sizes have no pairs left. */
  soldOutSizes: number;
  archived: boolean;
  /** ISO date. */
  updatedAt: string;
}

/** The full admin view of one product, as loaded into the edit form. */
export interface AdminProduct {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: ProductCategory;
  /** Kobo. */
  price: number;
  imageUrl?: string;
  images: string[];
  /** Sizes in ascending order. */
  variants: AdminProductVariant[];
  /** Only sizes with pairs on hold, ascending. */
  heldBySize: AdminHeldSize[];
  archived: boolean;
  /** ISO date, or null while active. */
  archivedAt: string | null;
  /** Send back unchanged on update; it moves with every admin write. */
  revision: number;
  /** ISO dates. */
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductListResult {
  products: AdminProductRow[];
}

export interface AdminProductResult {
  product: AdminProduct;
}

/** Photo formats an admin may upload (also enforced by the server and Cloudinary). */
export const PRODUCT_IMAGE_FORMATS = ['jpg', 'png', 'webp'] as const;

export type ProductImageFormat = (typeof PRODUCT_IMAGE_FORMATS)[number];

/** The largest photo an admin may upload: 5 MB. */
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * Response of `POST /api/admin/product-images`: the delivery URL to save on the
 * product, plus public facts about the stored asset. Never any credential.
 */
export interface ProductImageUploadResult {
  /** HTTPS delivery URL in this store's Cloudinary folder. */
  url: string;
  /** Cloudinary public ID (folder + generated name), for support and later cleanup. */
  publicId: string;
  format: ProductImageFormat;
  width: number;
  height: number;
  bytes: number;
}

/** Which products the admin table lists. */
export const ADMIN_PRODUCT_STATUSES = ['active', 'archived', 'all'] as const;

export const adminProductStatusSchema = z.enum(ADMIN_PRODUCT_STATUSES);

export type AdminProductStatus = z.infer<typeof adminProductStatusSchema>;

/** Query for `GET /api/admin/products`. Defaults to active products; unknown keys are stripped. */
export const adminProductListQuerySchema = z.object({
  status: adminProductStatusSchema.default('active'),
});

export type AdminProductListQuery = z.infer<typeof adminProductListQuerySchema>;
