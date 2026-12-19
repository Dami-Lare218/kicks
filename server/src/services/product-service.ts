import type { Types } from 'mongoose';

import {
  LOW_STOCK_THRESHOLD,
  productSlugSchema,
  type ProductCategory,
  type ProductDetail,
  type ProductDetailSize,
  type ProductListQuery,
  type ProductSize,
  type ProductSort,
  type ProductSummary,
} from '@kicks/shared';

import { Product } from '../models/product.js';
import { ACTIVE_PRODUCT_FILTER } from './product-visibility.js';

/** Upper bound on one listing response, until pagination exists. */
export const MAX_LISTED_PRODUCTS = 100;

/** Only the fields a catalogue card needs; never the description. */
const LISTING_FIELDS = 'name slug price category imageUrl variants';

type SortSpec = Record<string, 1 | -1>;

const SORTS: Record<ProductSort, SortSpec> = {
  newest: { createdAt: -1, _id: -1 },
  'price-asc': { price: 1, _id: 1 },
  'price-desc': { price: -1, _id: -1 },
};

/** A product as read for the listing (a lean document with the listing fields). */
export interface ListedProduct {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  price: number;
  category: ProductCategory;
  imageUrl?: string | null;
  variants: { size: number; stock: number }[];
}

/** Public card data: sizes ascending, stock reduced to `inStock`. */
export function toProductSummary(product: ListedProduct): ProductSummary {
  const sizes: ProductSize[] = [...product.variants]
    .sort((a, b) => a.size - b.size)
    .map((variant) => ({ size: variant.size, inStock: variant.stock > 0 }));

  return {
    id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    price: product.price,
    category: product.category,
    ...(product.imageUrl ? { imageUrl: product.imageUrl } : {}),
    sizes,
  };
}

/** Lists products for the public catalogue, optionally by category, in the requested order. */
export async function listProducts(query: ProductListQuery): Promise<ProductSummary[]> {
  const filter = query.category
    ? { ...ACTIVE_PRODUCT_FILTER, category: query.category }
    : { ...ACTIVE_PRODUCT_FILTER };

  const products = await Product.find(filter)
    .select(LISTING_FIELDS)
    .sort(SORTS[query.sort])
    .limit(MAX_LISTED_PRODUCTS)
    .lean<ListedProduct[]>();

  return products.map(toProductSummary);
}

/** Fields the detail page needs. Stock is read only to work out availability. */
const DETAIL_FIELDS = 'name slug description price category imageUrl images variants';

/** A product as read for the detail page (a lean document with the detail fields). */
export interface DetailedProduct extends ListedProduct {
  description?: string | null;
  images?: string[] | null;
}

/** The main photo first, then the extra photos, without blanks or duplicates. */
function collectImages(product: DetailedProduct): string[] {
  const candidates = [product.imageUrl, ...(product.images ?? [])];
  const images: string[] = [];
  for (const candidate of candidates) {
    const image = candidate?.trim();
    if (image && !images.includes(image)) {
      images.push(image);
    }
  }
  return images;
}

/** Public detail data: sizes ascending, stock reduced to `inStock` and `lowStock`. */
export function toProductDetail(product: DetailedProduct): ProductDetail {
  const sizes: ProductDetailSize[] = [...product.variants]
    .sort((a, b) => a.size - b.size)
    .map((variant) => ({
      size: variant.size,
      inStock: variant.stock > 0,
      lowStock: variant.stock > 0 && variant.stock <= LOW_STOCK_THRESHOLD,
    }));

  return {
    id: product._id.toString(),
    name: product.name,
    slug: product.slug,
    price: product.price,
    category: product.category,
    description: product.description ?? '',
    images: collectImages(product),
    sizes,
  };
}

/**
 * Finds one active product by slug for the public detail page. An archived
 * product is not found. A slug that is not well formed cannot exist, so it
 * returns `null` without querying the database.
 */
export async function getProductBySlug(slug: string): Promise<ProductDetail | null> {
  const parsed = productSlugSchema.safeParse(slug);
  if (!parsed.success) {
    return null;
  }

  const product = await Product.findOne({ ...ACTIVE_PRODUCT_FILTER, slug: parsed.data })
    .select(DETAIL_FIELDS)
    .lean<DetailedProduct>();

  return product ? toProductDetail(product) : null;
}
