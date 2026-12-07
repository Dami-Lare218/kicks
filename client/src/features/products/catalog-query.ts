import { productListQuerySchema, type ProductListQuery } from '@kicks/shared';

const { category: categorySchema, sort: sortSchema } = productListQuerySchema.shape;

/**
 * Reads the catalogue query from the URL with the shared schema. Each field is
 * checked on its own, so one invalid value (for example `?category=sandals`)
 * falls back to its default instead of breaking the page.
 */
export function parseCatalogQuery(searchParams: URLSearchParams): ProductListQuery {
  const category = categorySchema.safeParse(searchParams.get('category') ?? undefined);
  const sort = sortSchema.safeParse(searchParams.get('sort') ?? undefined);

  return {
    ...(category.success && category.data ? { category: category.data } : {}),
    sort: sort.success ? sort.data : 'newest',
  };
}

/** The query string for a catalogue query, leaving out defaults, e.g. `?category=running`. */
export function toCatalogSearch(query: ProductListQuery): string {
  const params = new URLSearchParams();
  if (query.category) {
    params.set('category', query.category);
  }
  if (query.sort !== 'newest') {
    params.set('sort', query.sort);
  }
  const search = params.toString();
  return search ? `?${search}` : '';
}

/** The catalogue URL for a query, e.g. `/products?category=running&sort=price-asc`. */
export function toProductsPath(query: ProductListQuery): string {
  return `/products${toCatalogSearch(query)}`;
}
