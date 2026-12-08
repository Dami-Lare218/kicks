import type { ProductDetailSize } from '@kicks/shared';

/** The query parameter that carries a chosen size through login and signup. */
export const SIZE_PARAM = 'size';

/** A plain whole number of at most three digits: no sign, decimals or other text. */
const WHOLE_SIZE = /^\d{1,3}$/;

/**
 * The size to preselect from `?size=`, which is untrusted input. It is used only
 * when there is exactly one value, it is a plain whole number, and the loaded
 * product has that size in stock. Anything else selects nothing.
 */
export function getRestorableSize(
  searchParams: URLSearchParams,
  sizes: readonly ProductDetailSize[],
): number | null {
  const values = searchParams.getAll(SIZE_PARAM);
  if (values.length !== 1) {
    return null;
  }

  const [value = ''] = values;
  if (!WHOLE_SIZE.test(value)) {
    return null;
  }

  const requested = Number(value);
  const match = sizes.find((option) => option.size === requested);
  return match?.inStock ? match.size : null;
}

/** The local product path that returns to a product with a size chosen. */
export function productReturnPath(slug: string, size: number): string {
  const search = new URLSearchParams({ [SIZE_PARAM]: String(size) });
  return `/products/${encodeURIComponent(slug)}?${search.toString()}`;
}
