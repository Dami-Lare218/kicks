import type { Types } from 'mongoose';

import type {
  ProductCategory,
  ProductListQuery,
  ProductSize,
  ProductSort,
  ProductSummary,
} from '@kicks/shared';

import { Product } from '../models/product.js';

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
  const filter = query.category ? { category: query.category } : {};

  const products = await Product.find(filter)
    .select(LISTING_FIELDS)
    .sort(SORTS[query.sort])
    .limit(MAX_LISTED_PRODUCTS)
    .lean<ListedProduct[]>();

  return products.map(toProductSummary);
}
