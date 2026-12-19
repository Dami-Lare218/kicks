import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mongo, Types } from 'mongoose';

import {
  adminProductUpdateSchema,
  type AdminProductCreateInput,
  type AdminProductUpdateInput,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import type { AdminProductRecord } from './admin-product-service.js';

// ---------------------------------------------------------------------------
// Product model mock. Each query returns a chain ending in `lean()`.
// ---------------------------------------------------------------------------

type Filter = Record<string, unknown>;

interface Chain<T> {
  select: jest.Mock<(fields: string) => Chain<T>>;
  sort: jest.Mock<(order: Record<string, number>) => Chain<T>>;
  limit: jest.Mock<(count: number) => Chain<T>>;
  lean: jest.Mock<() => Promise<T>>;
}

function chain<T>(): Chain<T> {
  const query: Chain<T> = { select: jest.fn(), sort: jest.fn(), limit: jest.fn(), lean: jest.fn() };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.limit.mockReturnValue(query);
  return query;
}

const listChain = chain<AdminProductRecord[]>();
const byIdChain = chain<AdminProductRecord | null>();
const updateChain = chain<AdminProductRecord | null>();

const find = jest.fn<(filter: Filter) => Chain<AdminProductRecord[]>>();
const findById = jest.fn<(id: Types.ObjectId) => Chain<AdminProductRecord | null>>();
const findOneAndUpdate =
  jest.fn<(filter: Filter, update: Filter, options: Filter) => Chain<AdminProductRecord | null>>();
const create = jest.fn<(doc: Filter) => Promise<{ toObject: () => AdminProductRecord }>>();

jest.unstable_mockModule('../models/product.js', () => ({
  Product: { find, findById, findOneAndUpdate, create },
}));

// Load the code under test only after its dependencies are mocked.
const {
  archiveProduct,
  buildUpdate,
  buildUpdateFilter,
  createProduct,
  EDITED_ELSEWHERE,
  explainConflict,
  getAdminProduct,
  heldSizeMessage,
  isAllowedProductImage,
  listAdminProducts,
  MAX_ADMIN_LISTED_PRODUCTS,
  removedSizesOf,
  restoreProduct,
  SAVE_CONFLICT,
  SLUG_TAKEN,
  stockChangedMessage,
  toAdminProduct,
  toAdminProductRow,
  updateProduct,
} = await import('./admin-product-service.js');

const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';
const OBJECT_ID = new Types.ObjectId(PRODUCT_ID);
const ORDER_ID = new Types.ObjectId('64b7f0c2a1b2c3d4e5f60900');
const CREATED = new Date('2026-12-01T09:00:00.000Z');
const UPDATED = new Date('2026-12-16T09:00:00.000Z');
const CLOUD = 'kicks-demo';
const OWN_CLOUDINARY_URL = `https://res.cloudinary.com/${CLOUD}/image/upload/v1734000000/kicks/products/abc123.jpg`;

function record(overrides: Partial<AdminProductRecord> = {}): AdminProductRecord {
  return {
    _id: OBJECT_ID,
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    description: 'A light daily trainer.',
    category: 'running',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    images: [],
    variants: [
      { size: 41, stock: 0 },
      { size: 40, stock: 5 },
    ],
    reservations: [],
    archived: false,
    archivedAt: null,
    revision: 2,
    createdAt: CREATED,
    updatedAt: UPDATED,
    ...overrides,
  };
}

function createInput(overrides: Partial<AdminProductCreateInput> = {}): AdminProductCreateInput {
  return {
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    description: 'A light daily trainer.',
    category: 'running',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    images: [],
    variants: [
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ],
    ...overrides,
  };
}

function updateInput(overrides: Partial<AdminProductUpdateInput> = {}): AdminProductUpdateInput {
  return {
    name: 'Lagos Pacer',
    description: 'A light daily trainer.',
    category: 'running',
    price: 9_000_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    images: [],
    variants: [
      { size: 40, stock: 8 },
      { size: 41, stock: 0 },
    ],
    revision: 2,
    expectedVariants: [
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ],
    ...overrides,
  };
}

async function expectHttpError(
  promise: Promise<unknown>,
  expected: { status: number; message: string; fieldErrors?: Record<string, string[]> },
): Promise<void> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject(expected);
}

beforeEach(() => {
  for (const query of [listChain, byIdChain, updateChain]) {
    query.select.mockClear();
    query.sort.mockClear();
    query.limit.mockClear();
    query.lean.mockReset();
  }
  listChain.lean.mockResolvedValue([]);
  byIdChain.lean.mockResolvedValue(record());
  updateChain.lean.mockResolvedValue(record());
  find.mockReset();
  find.mockReturnValue(listChain);
  findById.mockReset();
  findById.mockReturnValue(byIdChain);
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockReturnValue(updateChain);
  create.mockReset();
  create.mockImplementation((doc) =>
    Promise.resolve({
      toObject: (): AdminProductRecord => ({ ...record(), ...doc, _id: OBJECT_ID }),
    }),
  );
  process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
  delete process.env.CLOUDINARY_FOLDER;
});

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

describe('toAdminProduct', () => {
  it('returns stock counts in size order and sums holds per size, without order IDs', () => {
    const product = toAdminProduct(
      record({
        reservations: [
          { size: 40, quantity: 2 },
          { size: 40, quantity: 1 },
          { size: 41, quantity: 0 },
        ],
      }),
    );

    expect(product.variants).toEqual([
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ]);
    expect(product.heldBySize).toEqual([{ size: 40, held: 3 }]);
    expect(JSON.stringify(product)).not.toContain('reservations');
    expect(JSON.stringify(product)).not.toContain(ORDER_ID.toString());
  });

  it('treats a product written before the admin fields existed as active at revision 0', () => {
    const product = toAdminProduct(
      record({ archived: undefined, archivedAt: undefined, revision: undefined }),
    );

    expect(product).toMatchObject({ archived: false, archivedAt: null, revision: 0 });
  });

  it('formats dates as ISO strings and fills an empty description and gallery', () => {
    const product = toAdminProduct(
      record({ description: null, images: null, archived: true, archivedAt: UPDATED }),
    );

    expect(product).toMatchObject({
      description: '',
      images: [],
      archived: true,
      archivedAt: UPDATED.toISOString(),
      createdAt: CREATED.toISOString(),
      updatedAt: UPDATED.toISOString(),
    });
  });

  it('leaves out a missing main photo', () => {
    expect(toAdminProduct(record({ imageUrl: null }))).not.toHaveProperty('imageUrl');
  });
});

describe('toAdminProductRow', () => {
  it('totals the stock and counts sold-out sizes', () => {
    const row = toAdminProductRow(
      record({
        variants: [
          { size: 40, stock: 5 },
          { size: 41, stock: 0 },
          { size: 42, stock: 3 },
        ],
      }),
    );

    expect(row).toMatchObject({ totalStock: 8, sizeCount: 3, soldOutSizes: 1, archived: false });
  });
});

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

describe('listAdminProducts', () => {
  it('lists active products by default filter, newest change first, capped', async () => {
    listChain.lean.mockResolvedValue([record()]);

    const rows = await listAdminProducts({ status: 'active' });

    expect(find).toHaveBeenCalledWith({ archived: { $ne: true } });
    expect(listChain.sort).toHaveBeenCalledWith({ updatedAt: -1, _id: -1 });
    expect(listChain.limit).toHaveBeenCalledWith(MAX_ADMIN_LISTED_PRODUCTS);
    expect(rows).toHaveLength(1);
  });

  it('lists only archived products', async () => {
    await listAdminProducts({ status: 'archived' });

    expect(find).toHaveBeenCalledWith({ archived: true });
  });

  it('lists every product for all', async () => {
    await listAdminProducts({ status: 'all' });

    expect(find).toHaveBeenCalledWith({});
  });

  it('never reads reservations for the table', async () => {
    await listAdminProducts({ status: 'all' });

    expect(listChain.select.mock.calls[0]?.[0]).not.toContain('reservations');
  });
});

describe('getAdminProduct', () => {
  it('returns an archived product too', async () => {
    byIdChain.lean.mockResolvedValue(record({ archived: true, archivedAt: UPDATED }));

    await expect(getAdminProduct(PRODUCT_ID)).resolves.toMatchObject({ archived: true });
  });

  it('reads only the size and quantity of reservations', async () => {
    await getAdminProduct(PRODUCT_ID);

    const fields = byIdChain.select.mock.calls[0]?.[0] ?? '';
    expect(fields).toContain('reservations.size');
    expect(fields).toContain('reservations.quantity');
    expect(fields.split(' ')).not.toContain('reservations');
  });

  it('is 404 for an unknown product', async () => {
    byIdChain.lean.mockResolvedValue(null);

    await expectHttpError(getAdminProduct(PRODUCT_ID), {
      status: 404,
      message: 'Product not found',
    });
  });

  it('is 404 without querying for a malformed ID', async () => {
    await expectHttpError(getAdminProduct('not-an-id'), {
      status: 404,
      message: 'Product not found',
    });
    expect(findById).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Images
// ---------------------------------------------------------------------------

describe('isAllowedProductImage', () => {
  it('accepts local photos', () => {
    expect(isAllowedProductImage('/images/products/ikoyi-low.jpg')).toBe(true);
  });

  it('accepts a photo in this store’s Cloudinary folder', () => {
    expect(isAllowedProductImage(OWN_CLOUDINARY_URL)).toBe(true);
    expect(
      isAllowedProductImage(
        `https://res.cloudinary.com/${CLOUD}/image/upload/kicks/products/x.png`,
      ),
    ).toBe(true);
  });

  it('refuses another cloud or another folder', () => {
    expect(
      isAllowedProductImage(
        'https://res.cloudinary.com/someone-else/image/upload/kicks/products/x.jpg',
      ),
    ).toBe(false);
    expect(
      isAllowedProductImage(`https://res.cloudinary.com/${CLOUD}/image/upload/other/x.jpg`),
    ).toBe(false);
    expect(
      isAllowedProductImage(
        `https://res.cloudinary.com/${CLOUD}/image/upload/kicks/products/nested/x.jpg`,
      ),
    ).toBe(false);
  });

  it('honours a configured folder', () => {
    process.env.CLOUDINARY_FOLDER = '/shop/shoes/';

    expect(
      isAllowedProductImage(`https://res.cloudinary.com/${CLOUD}/image/upload/shop/shoes/x.jpg`),
    ).toBe(true);
    expect(isAllowedProductImage(OWN_CLOUDINARY_URL)).toBe(false);
  });

  it('refuses every Cloudinary URL while no cloud name is configured', () => {
    delete process.env.CLOUDINARY_CLOUD_NAME;

    expect(isAllowedProductImage(OWN_CLOUDINARY_URL)).toBe(false);
    expect(isAllowedProductImage('/images/products/ikoyi-low.jpg')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

describe('createProduct', () => {
  it('creates an active product at revision 0 with its slug and sorted sizes', async () => {
    const product = await createProduct(
      createInput({
        variants: [
          { size: 42, stock: 1 },
          { size: 40, stock: 2 },
        ],
      }),
    );

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        slug: 'lagos-pacer',
        archived: false,
        revision: 0,
        variants: [
          { size: 40, stock: 2 },
          { size: 42, stock: 1 },
        ],
      }),
    );
    expect(create.mock.calls[0]?.[0]).not.toHaveProperty('reservations');
    expect(product.slug).toBe('lagos-pacer');
  });

  it('accepts a price of zero', async () => {
    await createProduct(createInput({ price: 0 }));

    expect(create).toHaveBeenCalledWith(expect.objectContaining({ price: 0 }));
  });

  it('answers 409 with a slug field error for a slug in use', async () => {
    create.mockRejectedValue(
      new mongo.MongoServerError({ message: 'E11000 duplicate key error', code: 11000 }),
    );

    await expectHttpError(createProduct(createInput()), {
      status: 409,
      message: SLUG_TAKEN,
      fieldErrors: { slug: [SLUG_TAKEN] },
    });
  });

  it('refuses a Cloudinary photo from another account with a field error, writing nothing', async () => {
    await expectHttpError(
      createProduct(
        createInput({
          images: [
            OWN_CLOUDINARY_URL,
            'https://res.cloudinary.com/evil/image/upload/kicks/products/x.jpg',
          ],
        }),
      ),
      {
        status: 400,
        message: 'Validation failed',
        fieldErrors: { 'images.1': ['Choose a photo uploaded to Kicks'] },
      },
    );
    expect(create).not.toHaveBeenCalled();
  });

  it('passes on other database errors', async () => {
    create.mockRejectedValue(new Error('connection lost'));

    await expect(createProduct(createInput())).rejects.toThrow('connection lost');
  });
});

// ---------------------------------------------------------------------------
// Update: the compare-and-set
// ---------------------------------------------------------------------------

describe('buildUpdateFilter', () => {
  it('requires the revision, the same sizes and each size’s loaded stock', () => {
    const filter = buildUpdateFilter(
      OBJECT_ID,
      2,
      [
        { size: 40, stock: 5 },
        { size: 41, stock: 0 },
      ],
      [],
    );

    expect(filter).toEqual({
      _id: OBJECT_ID,
      revision: 2,
      variants: { $size: 2 },
      $and: [
        { variants: { $elemMatch: { size: 40, stock: 5 } } },
        { variants: { $elemMatch: { size: 41, stock: 0 } } },
      ],
    });
  });

  it('matches a product with no revision yet when the admin loaded revision 0', () => {
    expect(buildUpdateFilter(OBJECT_ID, 0, [{ size: 40, stock: 1 }], []).revision).toEqual({
      $in: [0, null],
    });
  });

  it('refuses to remove a size that any checkout holds', () => {
    const filter = buildUpdateFilter(OBJECT_ID, 2, [{ size: 40, stock: 1 }], [40]);

    expect(filter['reservations.size']).toEqual({ $nin: [40] });
  });

  it('never filters on reservations when no size is removed', () => {
    expect(buildUpdateFilter(OBJECT_ID, 2, [{ size: 40, stock: 1 }], [])).not.toHaveProperty(
      'reservations.size',
    );
  });

  it('omits $and for a product with no sizes (MongoDB refuses an empty $and)', () => {
    const filter = buildUpdateFilter(OBJECT_ID, 2, [], []);

    expect(filter).not.toHaveProperty('$and');
    expect(filter.variants).toEqual({ $size: 0 });
  });
});

describe('buildUpdate', () => {
  it('sets only the editable fields and moves the revision', () => {
    const update = buildUpdate(updateInput());

    expect(update).toEqual({
      $set: {
        name: 'Lagos Pacer',
        description: 'A light daily trainer.',
        category: 'running',
        price: 9_000_000,
        imageUrl: '/images/products/stride-runner-2.jpg',
        images: [],
        variants: [
          { size: 40, stock: 8 },
          { size: 41, stock: 0 },
        ],
      },
      $inc: { revision: 1 },
    });
  });

  it('never touches reservations, the slug or the archived state', () => {
    const body = adminProductUpdateSchema.parse({
      ...updateInput(),
      slug: 'new-slug',
      reservations: [],
      archived: true,
    });
    const update = JSON.stringify(buildUpdate(body));

    expect(update).not.toContain('reservations');
    expect(update).not.toContain('slug');
    expect(update).not.toContain('archived');
  });

  it('removes the main photo when the edit leaves it out', () => {
    const { imageUrl: _removed, ...input } = updateInput();

    expect(buildUpdate(input)).toMatchObject({ $unset: { imageUrl: 1 } });
  });
});

describe('removedSizesOf', () => {
  it('lists loaded sizes the edit leaves out', () => {
    expect(
      removedSizesOf(
        updateInput({
          variants: [
            { size: 41, stock: 2 },
            { size: 43, stock: 1 },
          ],
          expectedVariants: [
            { size: 40, stock: 5 },
            { size: 41, stock: 0 },
          ],
        }),
      ),
    ).toEqual([40]);
  });
});

describe('updateProduct', () => {
  it('saves with one atomic compare-and-set and returns the new version', async () => {
    updateChain.lean.mockResolvedValue(record({ revision: 3, price: 9_000_000 }));

    const product = await updateProduct(PRODUCT_ID, updateInput());

    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
    const [filter, update, options] = findOneAndUpdate.mock.calls[0] ?? [];
    expect(filter).toEqual(buildUpdateFilter(OBJECT_ID, 2, updateInput().expectedVariants, []));
    expect(update).toEqual(buildUpdate(updateInput()));
    expect(options).toEqual({ returnDocument: 'after', runValidators: true });
    expect(product).toMatchObject({ revision: 3, price: 9_000_000 });
    expect(findById).not.toHaveBeenCalled();
  });

  it('answers 409 when another admin saved first, writing nothing', async () => {
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(record({ revision: 3 }));

    await expectHttpError(updateProduct(PRODUCT_ID, updateInput()), {
      status: 409,
      message: EDITED_ELSEWHERE,
    });
    expect(findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('answers 409 naming the size when checkout changed its stock', async () => {
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(
      record({
        variants: [
          { size: 40, stock: 4 },
          { size: 41, stock: 0 },
        ],
      }),
    );

    await expectHttpError(updateProduct(PRODUCT_ID, updateInput()), {
      status: 409,
      message: stockChangedMessage(40),
    });
  });

  it('answers 409 when removing a size a checkout holds', async () => {
    const input = updateInput({ variants: [{ size: 41, stock: 0 }] });
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(record({ reservations: [{ size: 40, quantity: 1 }] }));

    await expectHttpError(updateProduct(PRODUCT_ID, input), {
      status: 409,
      message: heldSizeMessage(40),
      fieldErrors: { variants: [heldSizeMessage(40)] },
    });
    expect(findOneAndUpdate.mock.calls[0]?.[0]).toMatchObject({
      'reservations.size': { $nin: [40] },
    });
  });

  it('answers 404 when the product no longer exists', async () => {
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(null);

    await expectHttpError(updateProduct(PRODUCT_ID, updateInput()), {
      status: 404,
      message: 'Product not found',
    });
  });

  it('is 404 without querying for a malformed ID', async () => {
    await expectHttpError(updateProduct('nope', updateInput()), {
      status: 404,
      message: 'Product not found',
    });
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('refuses a foreign photo before writing', async () => {
    await expectHttpError(
      updateProduct(
        PRODUCT_ID,
        updateInput({
          imageUrl: 'https://res.cloudinary.com/evil/image/upload/kicks/products/x.jpg',
        }),
      ),
      {
        status: 400,
        message: 'Validation failed',
        fieldErrors: { imageUrl: ['Choose a photo uploaded to Kicks'] },
      },
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('explainConflict', () => {
  it('falls back to a general conflict when the product now matches (the race resolved)', () => {
    const error = explainConflict(
      {
        revision: 2,
        variants: [
          { size: 40, stock: 5 },
          { size: 41, stock: 0 },
        ],
        reservations: [],
      },
      updateInput(),
      [],
    );

    expect(error).toMatchObject({ status: 409, message: SAVE_CONFLICT });
  });

  it('reports a changed set of sizes as an edit elsewhere', () => {
    const error = explainConflict(
      { revision: 2, variants: [{ size: 40, stock: 5 }], reservations: [] },
      updateInput(),
      [],
    );

    expect(error).toMatchObject({ status: 409, message: EDITED_ELSEWHERE });
  });
});

// ---------------------------------------------------------------------------
// Archive and restore
// ---------------------------------------------------------------------------

describe('archiveProduct', () => {
  it('archives an active product, stamps the date and moves the revision', async () => {
    updateChain.lean.mockResolvedValue(
      record({ archived: true, archivedAt: UPDATED, revision: 3 }),
    );

    const product = await archiveProduct(PRODUCT_ID);

    const [filter, update] = findOneAndUpdate.mock.calls[0] ?? [];
    expect(filter).toEqual({ archived: { $ne: true }, _id: OBJECT_ID });
    expect(update).toEqual({
      $set: { archived: true, archivedAt: expect.any(Date) },
      $inc: { revision: 1 },
    });
    expect(JSON.stringify(update)).not.toContain('reservations');
    expect(product.archived).toBe(true);
  });

  it('returns an already archived product unchanged', async () => {
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(record({ archived: true, archivedAt: UPDATED }));

    await expect(archiveProduct(PRODUCT_ID)).resolves.toMatchObject({ archived: true });
  });

  it('is 404 for an unknown product', async () => {
    updateChain.lean.mockResolvedValue(null);
    byIdChain.lean.mockResolvedValue(null);

    await expectHttpError(archiveProduct(PRODUCT_ID), {
      status: 404,
      message: 'Product not found',
    });
  });
});

describe('restoreProduct', () => {
  it('restores an archived product and clears the archive date', async () => {
    updateChain.lean.mockResolvedValue(record({ archived: false, revision: 4 }));

    const product = await restoreProduct(PRODUCT_ID);

    const [filter, update] = findOneAndUpdate.mock.calls[0] ?? [];
    expect(filter).toEqual({ _id: OBJECT_ID, archived: true });
    expect(update).toEqual({
      $set: { archived: false },
      $unset: { archivedAt: 1 },
      $inc: { revision: 1 },
    });
    expect(product.archived).toBe(false);
  });

  it('returns an active product unchanged', async () => {
    updateChain.lean.mockResolvedValue(null);

    await expect(restoreProduct(PRODUCT_ID)).resolves.toMatchObject({ archived: false });
  });
});

// ---------------------------------------------------------------------------
// Concurrency model: the real compare-and-set filter evaluated against an
// in-memory product while checkout operations interleave. Checkout operations
// mirror stock-service: reserve (stock −qty + record), release (stock +qty −
// record), commit (−record), extend (expiry only). The E2E race specs
// (e2e/admin-products/stock-races.spec.ts) repeat this against MongoDB.
// ---------------------------------------------------------------------------

interface StoredProduct {
  revision?: number;
  variants: { size: number; stock: number }[];
  reservations: { order: Types.ObjectId; size: number; quantity: number; expiresAt: Date }[];
  name: string;
  price: number;
}

/** Evaluates exactly the operators `buildUpdateFilter` produces. */
function matchesAdminFilter(doc: StoredProduct, filter: Filter): boolean {
  const revision = filter.revision;
  const stored = doc.revision;
  if (typeof revision === 'number') {
    if (stored !== revision) return false;
  } else if (revision && typeof revision === 'object' && '$in' in revision) {
    const allowed = (revision as { $in: (number | null)[] }).$in;
    if (!allowed.includes(stored ?? null)) return false;
  }
  const size = (filter.variants as { $size: number }).$size;
  if (doc.variants.length !== size) return false;
  const conditions =
    (filter.$and as { variants: { $elemMatch: { size: number; stock: number } } }[] | undefined) ??
    [];
  for (const condition of conditions) {
    const { size: wanted, stock } = condition.variants.$elemMatch;
    if (!doc.variants.some((variant) => variant.size === wanted && variant.stock === stock)) {
      return false;
    }
  }
  const held = filter['reservations.size'] as { $nin: number[] } | undefined;
  if (held && doc.reservations.some((hold) => held.$nin.includes(hold.size))) return false;
  return true;
}

/** Applies `buildUpdate` the way MongoDB would. */
function applyAdminUpdate(doc: StoredProduct, update: Filter): void {
  const set = update.$set as Partial<StoredProduct>;
  Object.assign(doc, set);
  doc.revision = (doc.revision ?? 0) + (update.$inc as { revision: number }).revision;
}

function variant(doc: StoredProduct, size: number): { size: number; stock: number } {
  const found = doc.variants.find((item) => item.size === size);
  if (!found) throw new Error(`no EU ${size}`);
  return found;
}

const checkout = {
  reserve(doc: StoredProduct, size: number, quantity: number): boolean {
    const target = doc.variants.find((item) => item.size === size);
    if (!target || target.stock < quantity) return false;
    target.stock -= quantity;
    doc.reservations.push({ order: ORDER_ID, size, quantity, expiresAt: UPDATED });
    return true;
  },
  release(doc: StoredProduct, size: number): void {
    const index = doc.reservations.findIndex((hold) => hold.size === size);
    const hold = doc.reservations[index];
    if (!hold) return;
    const target = doc.variants.find((item) => item.size === size);
    if (target) target.stock += hold.quantity;
    doc.reservations.splice(index, 1);
  },
  commit(doc: StoredProduct): void {
    doc.reservations = [];
  },
  extend(doc: StoredProduct, expiresAt: Date): void {
    for (const hold of doc.reservations) hold.expiresAt = expiresAt;
  },
};

/** A snapshot of the stored product, as the admin's edit form loads it. */
function load(doc: StoredProduct): {
  revision: number;
  expectedVariants: { size: number; stock: number }[];
} {
  return {
    revision: doc.revision ?? 0,
    expectedVariants: doc.variants.map((item) => ({ size: item.size, stock: item.stock })),
  };
}

/** One admin save against the store: true if it wrote. */
function adminSave(doc: StoredProduct, input: AdminProductUpdateInput): boolean {
  const filter = buildUpdateFilter(
    OBJECT_ID,
    input.revision,
    input.expectedVariants,
    removedSizesOf(input),
  );
  if (!matchesAdminFilter(doc, filter)) return false;
  applyAdminUpdate(doc, buildUpdate(input));
  return true;
}

function freshStore(): StoredProduct {
  return {
    revision: 2,
    name: 'Lagos Pacer',
    price: 8_500_000,
    variants: [
      { size: 40, stock: 1 },
      { size: 41, stock: 3 },
    ],
    reservations: [],
  };
}

function edit(
  loaded: ReturnType<typeof load>,
  variants: { size: number; stock: number }[],
): AdminProductUpdateInput {
  return updateInput({ ...loaded, variants });
}

describe('concurrency model: admin edits against checkout', () => {
  it('R1: a reservation after the admin loaded makes the save write nothing; reservations survive', () => {
    const doc = freshStore();
    const loaded = load(doc);
    expect(checkout.reserve(doc, 40, 1)).toBe(true);
    const before = structuredClone(doc);

    const wrote = adminSave(
      doc,
      edit(loaded, [
        { size: 40, stock: 5 },
        { size: 41, stock: 3 },
      ]),
    );

    expect(wrote).toBe(false);
    expect(doc).toEqual(before);
    expect(variant(doc, 40).stock).toBe(0);
    expect(doc.reservations).toHaveLength(1);
  });

  it('R1: a save before the reservation wins, and checkout then reserves from the new stock', () => {
    const doc = freshStore();
    const loaded = load(doc);

    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 5 },
          { size: 41, stock: 3 },
        ]),
      ),
    ).toBe(true);
    expect(checkout.reserve(doc, 40, 1)).toBe(true);

    expect(variant(doc, 40).stock).toBe(4);
    expect(doc.reservations).toHaveLength(1);
    expect(doc.revision).toBe(3);
  });

  it('R2: a release after the admin loaded makes the save write nothing', () => {
    const doc = freshStore();
    checkout.reserve(doc, 41, 2);
    const loaded = load(doc);
    checkout.release(doc, 41);

    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 1 },
          { size: 41, stock: 9 },
        ]),
      ),
    ).toBe(false);
    expect(variant(doc, 41).stock).toBe(3);
    expect(doc.reservations).toHaveLength(0);
  });

  it('R2: a release after the save adds the held pairs to the new available stock', () => {
    const doc = freshStore();
    checkout.reserve(doc, 41, 2);
    const loaded = load(doc);

    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 1 },
          { size: 41, stock: 10 },
        ]),
      ),
    ).toBe(true);
    checkout.release(doc, 41);

    expect(variant(doc, 41).stock).toBe(12);
    expect(doc.reservations).toHaveLength(0);
  });

  it('R3: a held size cannot be removed; after the commit the same removal succeeds', () => {
    const doc = freshStore();
    checkout.reserve(doc, 41, 1);
    const loaded = load(doc);
    const removal = edit(loaded, [{ size: 40, stock: 1 }]);

    expect(adminSave(doc, removal)).toBe(false);
    expect(doc.variants).toHaveLength(2);

    checkout.commit(doc);
    expect(adminSave(doc, removal)).toBe(true);
    expect(doc.variants).toEqual([{ size: 40, stock: 1 }]);
  });

  it('R3: committing never restores stock and never conflicts with an edit of another size', () => {
    const doc = freshStore();
    checkout.reserve(doc, 41, 1);
    const loaded = load(doc);
    checkout.commit(doc);

    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 6 },
          { size: 41, stock: 2 },
        ]),
      ),
    ).toBe(true);
    expect(variant(doc, 40).stock).toBe(6);
    expect(variant(doc, 41).stock).toBe(2);
  });

  it('extending a hold’s expiry never causes a conflict', () => {
    const doc = freshStore();
    checkout.reserve(doc, 41, 1);
    const loaded = load(doc);
    checkout.extend(doc, new Date('2026-12-16T12:00:00.000Z'));

    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 2 },
          { size: 41, stock: 2 },
        ]),
      ),
    ).toBe(true);
    expect(doc.reservations).toHaveLength(1);
  });

  it('two admins: the second save from the same snapshot writes nothing', () => {
    const doc = freshStore();
    const first = load(doc);
    const second = load(doc);

    expect(
      adminSave(
        doc,
        edit(first, [
          { size: 40, stock: 7 },
          { size: 41, stock: 3 },
        ]),
      ),
    ).toBe(true);
    expect(
      adminSave(
        doc,
        edit(second, [
          { size: 40, stock: 9 },
          { size: 41, stock: 3 },
        ]),
      ),
    ).toBe(false);
    expect(variant(doc, 40).stock).toBe(7);
  });

  it('a product written before revisions existed can be edited once from revision 0', () => {
    const doc = freshStore();
    delete doc.revision;
    const loaded = load(doc);

    expect(loaded.revision).toBe(0);
    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 2 },
          { size: 41, stock: 3 },
        ]),
      ),
    ).toBe(true);
    expect(doc.revision).toBe(1);
    expect(
      adminSave(
        doc,
        edit(loaded, [
          { size: 40, stock: 4 },
          { size: 41, stock: 3 },
        ]),
      ),
    ).toBe(false);
  });

  it('every interleaving of one reserve with one save keeps stock and holds consistent', () => {
    for (const saveFirst of [true, false]) {
      const doc = freshStore();
      const loaded = load(doc);
      const steps = saveFirst ? ['save', 'reserve'] : ['reserve', 'save'];
      let saved = false;
      let reserved = false;
      for (const step of steps) {
        if (step === 'save') {
          saved = adminSave(
            doc,
            edit(loaded, [
              { size: 40, stock: 5 },
              { size: 41, stock: 3 },
            ]),
          );
        } else {
          reserved = checkout.reserve(doc, 40, 1);
        }
      }
      const held = doc.reservations.reduce((sum, hold) => sum + hold.quantity, 0);
      const expectedTotal = (saved ? 5 : 1) - (reserved ? 1 : 0);

      expect(variant(doc, 40).stock).toBeGreaterThanOrEqual(0);
      expect(variant(doc, 40).stock).toBe(expectedTotal);
      expect(held).toBe(reserved ? 1 : 0);
      expect(saved).toBe(saveFirst);
    }
  });
});
