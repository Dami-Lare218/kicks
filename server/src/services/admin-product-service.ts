import { mongo, Types } from 'mongoose';

import {
  objectIdSchema,
  type AdminHeldSize,
  type AdminProduct,
  type AdminProductCreateInput,
  type AdminProductListQuery,
  type AdminProductRow,
  type AdminProductUpdateInput,
  type AdminVariantInput,
  type FieldErrors,
  type ProductCategory,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { Product } from '../models/product.js';
import { getCloudinaryDelivery, isOwnCloudinaryImageUrl } from './cloudinary-config.js';
import { ACTIVE_PRODUCT_FILTER } from './product-visibility.js';

/**
 * Admin product management (plans/feat/admin-products.md, Phase 2). Admin views
 * include stock counts. Rules that protect checkout:
 * - No admin write ever names `reservations` or `slug`.
 * - An edit is one atomic compare-and-set (`buildUpdateFilter`): it only writes
 *   if the revision and every size's stock are still what the admin loaded, and
 *   no removed size is held by a checkout. Otherwise nothing is written (409).
 * - Archiving keeps the document; order snapshots are never touched here.
 */

/** Upper bound on one admin listing, until pagination exists (like the catalogue). */
export const MAX_ADMIN_LISTED_PRODUCTS = 100;

const DUPLICATE_KEY_CODE = 11000;
export const PRODUCT_NOT_FOUND = 'Product not found';
export const SLUG_TAKEN = 'That slug is already used by another product';
export const IMAGE_NOT_ALLOWED = 'Choose a photo uploaded to Kicks';
export const EDITED_ELSEWHERE =
  'This product was edited somewhere else. Reload to see the latest version.';
export const SAVE_CONFLICT =
  'This product changed while you were saving. Reload to see the latest version.';

export function stockChangedMessage(size: number): string {
  return `Stock for EU ${size} changed because of a checkout. Reload to see the latest stock.`;
}

export function heldSizeMessage(size: number): string {
  return `EU ${size} is held by a checkout in progress, so it can't be removed yet.`;
}

/** Fields for one table row. */
const ROW_FIELDS = 'name slug category price imageUrl variants archived updatedAt';

/**
 * Fields for the edit form. Of the reservations only size and quantity are read,
 * to show pairs on hold; order IDs never leave the database.
 */
const DETAIL_FIELDS =
  'name slug description category price imageUrl images variants reservations.size reservations.quantity archived archivedAt revision createdAt updatedAt';

/** Read only to explain why a compare-and-set did not match. */
const CONFLICT_FIELDS = 'revision variants reservations.size reservations.quantity';

interface StoredVariant {
  size: number;
  stock: number;
}

interface StoredHold {
  size: number;
  quantity: number;
}

/** A product as read for admin views (a lean document). Older documents may lack the admin fields. */
export interface AdminProductRecord {
  _id: Types.ObjectId;
  name: string;
  slug: string;
  description?: string | null;
  category: ProductCategory;
  price: number;
  imageUrl?: string | null;
  images?: string[] | null;
  variants: StoredVariant[];
  reservations?: StoredHold[] | null;
  archived?: boolean | null;
  archivedAt?: Date | null;
  revision?: number | null;
  createdAt: Date;
  updatedAt: Date;
}

type AdminRowRecord = Pick<
  AdminProductRecord,
  | '_id'
  | 'name'
  | 'slug'
  | 'category'
  | 'price'
  | 'imageUrl'
  | 'variants'
  | 'archived'
  | 'updatedAt'
>;

type ConflictRecord = Pick<AdminProductRecord, 'revision' | 'variants' | 'reservations'>;

function sortedVariants(variants: readonly StoredVariant[]): StoredVariant[] {
  return [...variants]
    .sort((a, b) => a.size - b.size)
    .map((variant) => ({ size: variant.size, stock: variant.stock }));
}

/** Pairs on hold per size, only sizes with holds, ascending. */
function heldBySize(holds: readonly StoredHold[] | null | undefined): AdminHeldSize[] {
  const totals = new Map<number, number>();
  for (const hold of holds ?? []) {
    totals.set(hold.size, (totals.get(hold.size) ?? 0) + hold.quantity);
  }
  return [...totals.entries()]
    .filter(([, held]) => held > 0)
    .sort(([a], [b]) => a - b)
    .map(([size, held]) => ({ size, held }));
}

/** One admin table row: stock totals, no reservations. */
export function toAdminProductRow(record: AdminRowRecord): AdminProductRow {
  return {
    id: record._id.toString(),
    name: record.name,
    slug: record.slug,
    category: record.category,
    price: record.price,
    ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}),
    totalStock: record.variants.reduce((sum, variant) => sum + Math.max(variant.stock, 0), 0),
    sizeCount: record.variants.length,
    soldOutSizes: record.variants.filter((variant) => variant.stock <= 0).length,
    archived: record.archived === true,
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** The admin edit view. Holds are summed per size; order IDs are never included. */
export function toAdminProduct(record: AdminProductRecord): AdminProduct {
  return {
    id: record._id.toString(),
    name: record.name,
    slug: record.slug,
    description: record.description ?? '',
    category: record.category,
    price: record.price,
    ...(record.imageUrl ? { imageUrl: record.imageUrl } : {}),
    images: record.images ?? [],
    variants: sortedVariants(record.variants),
    heldBySize: heldBySize(record.reservations),
    archived: record.archived === true,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    revision: record.revision ?? 0,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** A malformed ID can't name any product, so it is a 404 without querying. */
function parseProductId(productId: string): Types.ObjectId {
  const parsed = objectIdSchema.safeParse(productId);
  if (!parsed.success) {
    throw new HttpError(404, PRODUCT_NOT_FOUND);
  }
  return new Types.ObjectId(parsed.data);
}

/**
 * The shared schema already limits photos to local paths and Cloudinary URLs;
 * this also requires a Cloudinary URL to be in this store's own cloud and
 * folder (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_FOLDER`). Without a cloud name
 * configured, no Cloudinary URL is accepted.
 */
export function isAllowedProductImage(url: string): boolean {
  if (url.startsWith('/images/')) {
    return true;
  }
  const delivery = getCloudinaryDelivery();
  return delivery ? isOwnCloudinaryImageUrl(url, delivery) : false;
}

function assertAllowedImages(input: { imageUrl?: string | undefined; images: string[] }): void {
  const fieldErrors: FieldErrors = {};
  if (input.imageUrl !== undefined && !isAllowedProductImage(input.imageUrl)) {
    fieldErrors.imageUrl = [IMAGE_NOT_ALLOWED];
  }
  input.images.forEach((url, index) => {
    if (!isAllowedProductImage(url)) {
      fieldErrors[`images.${index}`] = [IMAGE_NOT_ALLOWED];
    }
  });
  if (Object.keys(fieldErrors).length > 0) {
    throw new HttpError(400, 'Validation failed', fieldErrors);
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  return error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY_CODE;
}

/** The editable fields, in one place, so `reservations`, `slug` and the admin state are never set. */
function editableFields(
  input: AdminProductCreateInput | AdminProductUpdateInput,
): Record<string, unknown> {
  return {
    name: input.name,
    description: input.description,
    category: input.category,
    price: input.price,
    images: input.images,
    variants: sortedVariants(input.variants),
    ...(input.imageUrl !== undefined ? { imageUrl: input.imageUrl } : {}),
  };
}

/** Lists products for the admin table, most recently changed first. */
export async function listAdminProducts(query: AdminProductListQuery): Promise<AdminProductRow[]> {
  const filter =
    query.status === 'active'
      ? { ...ACTIVE_PRODUCT_FILTER }
      : query.status === 'archived'
        ? { archived: true }
        : {};

  const products = await Product.find(filter)
    .select(ROW_FIELDS)
    .sort({ updatedAt: -1, _id: -1 })
    .limit(MAX_ADMIN_LISTED_PRODUCTS)
    .lean<AdminRowRecord[]>();

  return products.map(toAdminProductRow);
}

/** One product for the edit form, archived or not. */
export async function getAdminProduct(productId: string): Promise<AdminProduct> {
  const id = parseProductId(productId);
  const product = await Product.findById(id).select(DETAIL_FIELDS).lean<AdminProductRecord>();
  if (!product) {
    throw new HttpError(404, PRODUCT_NOT_FOUND);
  }
  return toAdminProduct(product);
}

/** Creates an active product at revision 0. The slug is final. */
export async function createProduct(input: AdminProductCreateInput): Promise<AdminProduct> {
  assertAllowedImages(input);
  try {
    const created = await Product.create({
      ...editableFields(input),
      slug: input.slug,
      archived: false,
      revision: 0,
    });
    return toAdminProduct(created.toObject<AdminProductRecord>());
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(409, SLUG_TAKEN, { slug: [SLUG_TAKEN] });
    }
    throw error;
  }
}

/**
 * The compare-and-set filter for an admin edit. It matches only if, since the
 * admin loaded the product:
 * - no other admin write happened (`revision`; a missing value counts as 0);
 * - it still has exactly the loaded sizes, each with the loaded stock, so any
 *   checkout reserve or release in between makes it miss;
 * - no size being removed is held by a checkout.
 * Checkout's `extendHolds` and `commitHolds` change neither stock nor revision,
 * so they never cause a conflict.
 */
export function buildUpdateFilter(
  id: Types.ObjectId,
  revision: number,
  expectedVariants: readonly AdminVariantInput[],
  removedSizes: readonly number[],
): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    _id: id,
    revision: revision === 0 ? { $in: [0, null] } : revision,
    variants: { $size: expectedVariants.length },
  };
  if (expectedVariants.length > 0) {
    filter.$and = expectedVariants.map((variant) => ({
      variants: { $elemMatch: { size: variant.size, stock: variant.stock } },
    }));
  }
  if (removedSizes.length > 0) {
    filter['reservations.size'] = { $nin: [...removedSizes] };
  }
  return filter;
}

/** The update for an admin edit: named fields only, and one step of the revision. */
export function buildUpdate(input: AdminProductUpdateInput): Record<string, unknown> {
  return {
    $set: editableFields(input),
    $inc: { revision: 1 },
    ...(input.imageUrl === undefined ? { $unset: { imageUrl: 1 } } : {}),
  };
}

/** Sizes in the loaded product that the edit leaves out. */
export function removedSizesOf(input: AdminProductUpdateInput): number[] {
  const kept = new Set(input.variants.map((variant) => variant.size));
  return input.expectedVariants.map((variant) => variant.size).filter((size) => !kept.has(size));
}

/**
 * Works out why the compare-and-set did not match, only to choose the message:
 * correctness comes from the atomic filter, and nothing was written.
 */
export function explainConflict(
  current: ConflictRecord | null,
  input: AdminProductUpdateInput,
  removedSizes: readonly number[],
): HttpError {
  if (!current) {
    return new HttpError(404, PRODUCT_NOT_FOUND);
  }
  if ((current.revision ?? 0) !== input.revision) {
    return new HttpError(409, EDITED_ELSEWHERE);
  }
  if (current.variants.length !== input.expectedVariants.length) {
    return new HttpError(409, EDITED_ELSEWHERE);
  }
  const currentStock = new Map(current.variants.map((variant) => [variant.size, variant.stock]));
  for (const expected of input.expectedVariants) {
    if (currentStock.get(expected.size) !== expected.stock) {
      return new HttpError(409, stockChangedMessage(expected.size));
    }
  }
  const heldSizes = new Set(heldBySize(current.reservations).map((hold) => hold.size));
  const blocked = removedSizes.filter((size) => heldSizes.has(size));
  const firstBlocked = blocked[0];
  if (firstBlocked !== undefined) {
    return new HttpError(409, heldSizeMessage(firstBlocked), {
      variants: blocked.map(heldSizeMessage),
    });
  }
  return new HttpError(409, SAVE_CONFLICT);
}

/** Saves an admin edit with one atomic compare-and-set; on a mismatch nothing is written. */
export async function updateProduct(
  productId: string,
  input: AdminProductUpdateInput,
): Promise<AdminProduct> {
  const id = parseProductId(productId);
  assertAllowedImages(input);

  const removedSizes = removedSizesOf(input);
  const updated = await Product.findOneAndUpdate(
    buildUpdateFilter(id, input.revision, input.expectedVariants, removedSizes),
    buildUpdate(input),
    { returnDocument: 'after', runValidators: true },
  )
    .select(DETAIL_FIELDS)
    .lean<AdminProductRecord>();
  if (updated) {
    return toAdminProduct(updated);
  }

  const current = await Product.findById(id).select(CONFLICT_FIELDS).lean<ConflictRecord>();
  throw explainConflict(current, input, removedSizes);
}

/**
 * Archives a product: hidden from the storefront and not purchasable. Holds of
 * checkouts already in progress still commit or release normally. Repeating it
 * is harmless and returns the product as it is.
 */
export async function archiveProduct(productId: string): Promise<AdminProduct> {
  const id = parseProductId(productId);
  const archived = await Product.findOneAndUpdate(
    { ...ACTIVE_PRODUCT_FILTER, _id: id },
    { $set: { archived: true, archivedAt: new Date() }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  )
    .select(DETAIL_FIELDS)
    .lean<AdminProductRecord>();
  return archived ? toAdminProduct(archived) : getAdminProduct(productId);
}

/** Restores an archived product. Repeating it is harmless and returns the product as it is. */
export async function restoreProduct(productId: string): Promise<AdminProduct> {
  const id = parseProductId(productId);
  const restored = await Product.findOneAndUpdate(
    { _id: id, archived: true },
    { $set: { archived: false }, $unset: { archivedAt: 1 }, $inc: { revision: 1 } },
    { returnDocument: 'after' },
  )
    .select(DETAIL_FIELDS)
    .lean<AdminProductRecord>();
  return restored ? toAdminProduct(restored) : getAdminProduct(productId);
}
