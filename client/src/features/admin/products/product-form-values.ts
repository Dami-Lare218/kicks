import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  fieldErrorsByPath,
  koboToNaira,
  nairaToKobo,
  type AdminProduct,
  type AdminProductCreateInput,
  type AdminProductUpdateInput,
  type FieldErrors,
  type ProductCategory,
} from '@kicks/shared';

/** One size row as typed. `key` keeps React rows stable when rows are removed. */
export interface VariantRowValue {
  key: string;
  size: string;
  stock: string;
}

/** The form as typed: numbers stay strings until they are checked. */
export interface ProductFormValues {
  name: string;
  slug: string;
  /** False while the slug still follows the name (create only). */
  slugEdited: boolean;
  category: ProductCategory | '';
  description: string;
  /** Naira, as typed. */
  price: string;
  imageUrl: string | null;
  images: string[];
  variants: VariantRowValue[];
}

/** The first message per field path, e.g. `price`, `variants.2.stock`, `images`. */
export type ProductFormErrors = Record<string, string>;

const SLUG_MAX_LENGTH = 100;
const SLUG_MESSAGE = 'Use lowercase letters, numbers and single hyphens, for example lagos-pacer';

let rowCount = 0;

export function newVariantRow(size = '', stock = ''): VariantRowValue {
  rowCount += 1;
  return { key: `size-row-${String(rowCount)}`, size, stock };
}

export function emptyProductFormValues(): ProductFormValues {
  return {
    name: '',
    slug: '',
    slugEdited: false,
    category: '',
    description: '',
    price: '',
    imageUrl: null,
    images: [],
    variants: [],
  };
}

/** The form filled from a loaded product. */
export function toProductFormValues(product: AdminProduct): ProductFormValues {
  return {
    name: product.name,
    slug: product.slug,
    slugEdited: true,
    category: product.category,
    description: product.description,
    price: String(koboToNaira(product.price)),
    imageUrl: product.imageUrl ?? null,
    images: product.images,
    variants: product.variants.map((variant) =>
      newVariantRow(String(variant.size), String(variant.stock)),
    ),
  };
}

/** A web address from a name: `Lagos Pacer 2` → `lagos-pacer-2`. Accents are dropped. */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
}

/** A whole-number field as typed. Blank is `NaN`, so the shared schema rejects it. */
function toNumber(text: string): number {
  const trimmed = text.trim();
  return trimmed === '' ? Number.NaN : Number(trimmed);
}

/** Naira as typed (commas allowed) → kobo. Blank or not a number stays `NaN`. */
function priceToKobo(text: string): number {
  return nairaToKobo(toNumber(text.replace(/,/g, '')));
}

/** First message per path, from the client schema or the server. */
export function firstErrors(errors: FieldErrors): ProductFormErrors {
  const result: ProductFormErrors = {};
  for (const [path, messages] of Object.entries(errors)) {
    const message = messages[0];
    if (message && !(path in result)) {
      result[path] = message;
    }
  }
  return result;
}

/**
 * Plainer messages where the shared schema speaks in stored units or has no
 * message of its own (category, slug). The rules themselves are the schema's.
 */
function adjustMessages(values: ProductFormValues, errors: ProductFormErrors): ProductFormErrors {
  const adjusted = { ...errors };
  if ('price' in adjusted && Number.isNaN(priceToKobo(values.price))) {
    adjusted.price =
      values.price.trim() === '' ? 'Enter a price' : 'Enter the price in naira, for example 85000';
  }
  if ('category' in adjusted) {
    adjusted.category = 'Choose a category';
  }
  if ('slug' in adjusted) {
    adjusted.slug = values.slug.trim() === '' ? 'Enter a web address' : SLUG_MESSAGE;
  }
  return adjusted;
}

function detailsInput(values: ProductFormValues): Record<string, unknown> {
  return {
    name: values.name,
    description: values.description,
    category: values.category,
    price: priceToKobo(values.price),
    ...(values.imageUrl ? { imageUrl: values.imageUrl } : {}),
    images: values.images,
    variants: values.variants.map((row) => ({
      size: toNumber(row.size),
      stock: toNumber(row.stock),
    })),
  };
}

type Checked<T> = { ok: true; data: T } | { ok: false; errors: ProductFormErrors };

/** Checks a new product with the shared create schema. */
export function checkCreate(values: ProductFormValues): Checked<AdminProductCreateInput> {
  const result = adminProductCreateSchema.safeParse({
    ...detailsInput(values),
    slug: values.slug.trim(),
  });
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    errors: adjustMessages(values, firstErrors(fieldErrorsByPath(result.error))),
  };
}

/**
 * Checks an edit with the shared update schema. `loaded` supplies the revision
 * and the stock each size had when the form was filled, for the server's
 * compare-and-set. The slug is never sent.
 */
export function checkUpdate(
  values: ProductFormValues,
  loaded: AdminProduct,
): Checked<AdminProductUpdateInput> {
  const result = adminProductUpdateSchema.safeParse({
    ...detailsInput(values),
    revision: loaded.revision,
    expectedVariants: loaded.variants.map(({ size, stock }) => ({ size, stock })),
  });
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    errors: adjustMessages(values, firstErrors(fieldErrorsByPath(result.error))),
  };
}

/** Field paths the form shows beside an input. Anything else is shown as a form message. */
export function isFieldPath(path: string): boolean {
  return /^(?:name|slug|category|description|price|imageUrl|images(?:\.\d+)?|variants(?:\.\d+\.(?:size|stock))?)$/.test(
    path,
  );
}
