import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { mongo, Types } from 'mongoose';

import type { CartItem } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import type { CartProductRecord, StoredCart } from './cart-service.js';

/** The chained query `findOne().select().lean()` / `findById().select().lean()`. */
interface LeanChain<T> {
  select: jest.Mock<(fields: string) => LeanChain<T>>;
  lean: jest.Mock<() => Promise<T>>;
}

function leanChain<T>(): LeanChain<T> {
  const chain: LeanChain<T> = { select: jest.fn(), lean: jest.fn() };
  chain.select.mockReturnValue(chain);
  return chain;
}

interface UpdateResult {
  matchedCount: number;
  modifiedCount: number;
  upsertedCount: number;
}

const cartQuery = leanChain<StoredCart | null>();
const cartFindOne = jest.fn<(filter: Record<string, unknown>) => LeanChain<StoredCart | null>>();
const updateOne =
  jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options?: Record<string, unknown>,
    ) => Promise<UpdateResult>
  >();
const findOneAndUpdate =
  jest.fn<
    (
      filter: Record<string, unknown>,
      update: Record<string, unknown>,
      options: Record<string, unknown>,
    ) => Promise<unknown>
  >();

const productsQuery = leanChain<CartProductRecord[]>();
const productFind = jest.fn<(filter: Record<string, unknown>) => LeanChain<CartProductRecord[]>>();
const productQuery = leanChain<CartProductRecord | null>();
const productFindById = jest.fn<(id: string) => LeanChain<CartProductRecord | null>>();

jest.unstable_mockModule('../models/cart.js', () => ({
  Cart: { findOne: cartFindOne, updateOne, findOneAndUpdate },
}));
jest.unstable_mockModule('../models/product.js', () => ({
  Product: { find: productFind, findById: productFindById },
}));

// Load the code under test only after its dependencies are mocked.
const { addItem, getCart, removeItem, toCartItem, toCartView, updateItemQuantity } =
  await import('./cart-service.js');

const USER_ID = '64b7f0c2a1b2c3d4e5f60001';
const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';
const OTHER_PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60719';

function product(overrides: Partial<CartProductRecord> = {}): CartProductRecord {
  return {
    _id: new Types.ObjectId(PRODUCT_ID),
    name: 'Stride Runner 2',
    slug: 'stride-runner-2',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    variants: [
      { size: 40, stock: 5 },
      { size: 41, stock: 2 },
      { size: 42, stock: 0 },
      { size: 43, stock: 20 },
    ],
    ...overrides,
  };
}

function line(size: number, quantity: number, productId = PRODUCT_ID): StoredCart['items'][number] {
  return { product: new Types.ObjectId(productId), size, quantity };
}

function storedCart(...items: StoredCart['items']): StoredCart {
  return { items };
}

/** The cart read before a change, then the cart read back afterwards. */
function cartReads(...reads: (StoredCart | null)[]): void {
  for (const read of reads) {
    cartQuery.lean.mockResolvedValueOnce(read);
  }
}

/** Expects the call to reject with an HttpError of this status and message. */
async function expectHttpError(
  promise: Promise<unknown>,
  status: number,
  message?: string,
): Promise<void> {
  let error: unknown = null;
  try {
    await promise;
  } catch (reason) {
    error = reason;
  }
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject(message ? { status, message } : { status });
}

function expectNoWrites(): void {
  expect(updateOne).not.toHaveBeenCalled();
  expect(findOneAndUpdate).not.toHaveBeenCalled();
}

beforeEach(() => {
  cartFindOne.mockReset();
  cartFindOne.mockReturnValue(cartQuery);
  cartQuery.select.mockClear();
  cartQuery.lean.mockReset();
  cartQuery.lean.mockResolvedValue(null);
  updateOne.mockReset();
  updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 1, upsertedCount: 0 });
  findOneAndUpdate.mockReset();
  findOneAndUpdate.mockResolvedValue({});
  productFind.mockReset();
  productFind.mockReturnValue(productsQuery);
  productsQuery.select.mockClear();
  productsQuery.lean.mockReset();
  productsQuery.lean.mockResolvedValue([product()]);
  productFindById.mockReset();
  productFindById.mockReturnValue(productQuery);
  productQuery.select.mockClear();
  productQuery.lean.mockReset();
  productQuery.lean.mockResolvedValue(product());
});

describe('toCartItem', () => {
  it('prices an available line with the current price in kobo', () => {
    const item: CartItem = toCartItem(line(40, 2), product());

    expect(item).toEqual({
      productId: PRODUCT_ID,
      size: 40,
      quantity: 2,
      product: {
        name: 'Stride Runner 2',
        slug: 'stride-runner-2',
        imageUrl: '/images/products/stride-runner-2.jpg',
      },
      unitPrice: 8_500_000,
      lineTotal: 17_000_000,
      status: 'available',
      canIncrease: true,
      lowStock: false,
    });
  });

  it('uses the price the product has now, not the price when it was added', () => {
    expect(toCartItem(line(40, 3), product({ price: 9_000_000 })).lineTotal).toBe(27_000_000);
  });

  it('never exposes a stock count', () => {
    const item = toCartItem(line(40, 1), product());

    expect(item).not.toHaveProperty('stock');
    expect(item).not.toHaveProperty('maxQuantity');
    expect(item).not.toHaveProperty('variants');
  });

  it('marks a line whose quantity has reached the stock as unable to increase', () => {
    expect(toCartItem(line(41, 2), product())).toMatchObject({
      status: 'available',
      canIncrease: false,
      lowStock: true,
    });
  });

  it('stops increases at 10 pairs even when more are in stock', () => {
    expect(toCartItem(line(43, 10), product()).canIncrease).toBe(false);
    expect(toCartItem(line(43, 9), product()).canIncrease).toBe(true);
  });

  it.each([
    [1, true],
    [3, true],
    [4, false],
  ])('flags low stock when %i pairs are left: %p', (stock, lowStock) => {
    const item = toCartItem(line(40, 1), product({ variants: [{ size: 40, stock }] }));
    expect(item.lowStock).toBe(lowStock);
  });

  it('marks a line holding more than is in stock as exceeds-stock', () => {
    expect(toCartItem(line(41, 3), product())).toMatchObject({
      status: 'exceeds-stock',
      canIncrease: false,
    });
  });

  it('marks a size with no stock as sold-out', () => {
    expect(toCartItem(line(42, 1), product())).toMatchObject({
      status: 'sold-out',
      canIncrease: false,
      lowStock: false,
    });
  });

  it('marks a size the product no longer has as unavailable', () => {
    expect(toCartItem(line(39, 1), product())).toMatchObject({
      status: 'unavailable',
      canIncrease: false,
    });
  });

  it('marks a deleted product as unavailable with no product details or price', () => {
    expect(toCartItem(line(40, 2), undefined)).toEqual({
      productId: PRODUCT_ID,
      size: 40,
      quantity: 2,
      product: null,
      unitPrice: null,
      lineTotal: 0,
      status: 'unavailable',
      canIncrease: false,
      lowStock: false,
    });
  });

  it('leaves out the image when the product has none', () => {
    const item = toCartItem(line(40, 1), product({ imageUrl: null }));
    expect(item.product).toEqual({ name: 'Stride Runner 2', slug: 'stride-runner-2' });
  });
});

describe('toCartView', () => {
  it('returns an empty cart when there is no stored cart', () => {
    expect(toCartView(null, [])).toEqual({
      items: [],
      itemCount: 0,
      subtotal: 0,
      hasIssues: false,
    });
  });

  it('totals every available line in whole kobo', () => {
    const other = product({
      _id: new Types.ObjectId(OTHER_PRODUCT_ID),
      price: 6_200_050,
      variants: [{ size: 44, stock: 8 }],
    });
    const view = toCartView(storedCart(line(40, 2), line(44, 3, OTHER_PRODUCT_ID)), [
      product(),
      other,
    ]);

    expect(view.itemCount).toBe(5);
    expect(view.subtotal).toBe(2 * 8_500_000 + 3 * 6_200_050);
    expect(Number.isInteger(view.subtotal)).toBe(true);
    expect(view.hasIssues).toBe(false);
  });

  it('leaves flagged lines out of the totals and reports issues', () => {
    const view = toCartView(
      storedCart(line(40, 1), line(41, 3), line(42, 1), line(44, 1, OTHER_PRODUCT_ID)),
      [product()],
    );

    expect(view.items.map((item) => item.status)).toEqual([
      'available',
      'exceeds-stock',
      'sold-out',
      'unavailable',
    ]);
    expect(view.itemCount).toBe(1);
    expect(view.subtotal).toBe(8_500_000);
    expect(view.hasIssues).toBe(true);
  });

  it('keeps the lines in the order they were added', () => {
    const view = toCartView(storedCart(line(43, 1), line(40, 1)), [product()]);
    expect(view.items.map((item) => item.size)).toEqual([43, 40]);
  });
});

describe('getCart', () => {
  it('returns an empty cart for a user without one, without creating one', async () => {
    const cart = await getCart(USER_ID);

    expect(cart).toEqual({ items: [], itemCount: 0, subtotal: 0, hasIssues: false });
    expect(productFind).not.toHaveBeenCalled();
    expectNoWrites();
  });

  it('reads only the signed-in user’s cart', async () => {
    await getCart(USER_ID);

    expect(cartFindOne).toHaveBeenCalledWith({ user: new Types.ObjectId(USER_ID) });
  });

  it('loads the cart’s products in one query and prices the lines', async () => {
    cartReads(storedCart(line(40, 2), line(41, 1)));

    const cart = await getCart(USER_ID);

    expect(productFind).toHaveBeenCalledTimes(1);
    expect(productFind).toHaveBeenCalledWith({
      _id: { $in: [new Types.ObjectId(PRODUCT_ID), new Types.ObjectId(PRODUCT_ID)] },
    });
    expect(productsQuery.select).toHaveBeenCalledWith(expect.not.stringContaining('description'));
    expect(cart.subtotal).toBe(3 * 8_500_000);
    expect(cart.itemCount).toBe(3);
  });

  it('shows a deleted product as unavailable instead of dropping it', async () => {
    cartReads(storedCart(line(40, 1)));
    productsQuery.lean.mockResolvedValue([]);

    const cart = await getCart(USER_ID);

    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.status).toBe('unavailable');
    expect(cart.subtotal).toBe(0);
    expect(cart.hasIssues).toBe(true);
    expectNoWrites();
  });

  it('passes on a database failure', async () => {
    cartQuery.lean.mockRejectedValue(new Error('connection lost'));

    await expect(getCart(USER_ID)).rejects.toThrow('connection lost');
  });
});

describe('addItem', () => {
  it('creates the cart on the first add with an upsert scoped to the user', async () => {
    cartReads(null, storedCart(line(40, 1)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 });

    const cart = await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    expect(updateOne).toHaveBeenCalledTimes(1);
    const [filter, update, options] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({ user: new Types.ObjectId(USER_ID) });
    expect(update).toEqual({
      $push: { items: { product: new Types.ObjectId(PRODUCT_ID), size: 40, quantity: 1 } },
    });
    expect(options).toMatchObject({ upsert: true, runValidators: true });
    expect(findOneAndUpdate).not.toHaveBeenCalled();
    expect(cart.items).toHaveLength(1);
    expect(cart.itemCount).toBe(1);
  });

  it('only creates the first line if a competing first add has not already added it', async () => {
    cartReads(null, storedCart(line(40, 1)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 1 });

    await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    // The same guards as any new line, so a cart created meanwhile is never pushed to twice.
    const [filter] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({
      user: new Types.ObjectId(USER_ID),
      items: {
        $not: { $elemMatch: { product: new Types.ObjectId(PRODUCT_ID), size: 40 } },
      },
      'items.19': { $exists: false },
    });
  });

  it('rejects with 409 when a competing first add created the cart first (duplicate key)', async () => {
    cartReads(null);
    updateOne.mockRejectedValue(
      new mongo.MongoServerError({ message: 'E11000 duplicate key error', code: 11000 }),
    );

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
      409,
      'Your cart changed. Please try again.',
    );
  });

  it('passes on any other database failure during the first add', async () => {
    cartReads(null);
    updateOne.mockRejectedValue(
      new mongo.MongoServerError({ message: 'not primary', code: 10107 }),
    );

    await expect(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
    ).rejects.toThrow('not primary');
  });

  it('does not upsert when the user already has a cart', async () => {
    cartReads(storedCart(line(43, 1)), storedCart(line(43, 1), line(40, 1)));

    await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    expect(updateOne.mock.calls[0]?.[2]).toMatchObject({ upsert: false });
  });

  it('increases the existing line for the same product and size instead of duplicating it', async () => {
    cartReads(storedCart(line(40, 1)), storedCart(line(40, 3)));

    const cart = await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 2 });

    expect(updateOne).toHaveBeenCalledTimes(1);
    const [filter, update] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({ user: new Types.ObjectId(USER_ID) });
    expect(update).toEqual({ $set: { 'items.$.quantity': 3 } });
    expect(findOneAndUpdate).not.toHaveBeenCalled();
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]?.quantity).toBe(3);
  });

  it('adds a different size of the same product as a separate line', async () => {
    cartReads(storedCart(line(40, 1)), storedCart(line(40, 1), line(41, 1)));

    const cart = await addItem(USER_ID, { productId: PRODUCT_ID, size: 41, quantity: 1 });

    const [filter, update] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({ user: new Types.ObjectId(USER_ID) });
    expect(update).toEqual({
      $push: { items: { product: new Types.ObjectId(PRODUCT_ID), size: 41, quantity: 1 } },
    });
    expect(cart.items.map((item) => item.size)).toEqual([40, 41]);
  });

  it('rejects an unknown product with 404', async () => {
    productQuery.lean.mockResolvedValue(null);

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
      404,
      'Product not found',
    );
    expectNoWrites();
  });

  it('rejects a size the product is not made in with 400 and a size field error', async () => {
    await expect(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 50, quantity: 1 }),
    ).rejects.toMatchObject({
      status: 400,
      fieldErrors: { size: ['This shoe is not made in that size'] },
    });
    expectNoWrites();
  });

  it('rejects a sold-out size with 409', async () => {
    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 42, quantity: 1 }),
      409,
      'EU 42 is sold out.',
    );
    expectNoWrites();
  });

  it('rejects a first add above the stock without giving the stock count', async () => {
    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 41, quantity: 3 }),
      409,
      "We don't have any more of EU 41 in stock.",
    );
    expectNoWrites();
  });

  it('rejects an increase that would go past the stock', async () => {
    cartReads(storedCart(line(41, 2)));

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 41, quantity: 1 }),
      409,
      "We don't have any more of EU 41 in stock.",
    );
    expectNoWrites();
  });

  it('rejects an increase that would go past 10 pairs even when more are in stock', async () => {
    cartReads(storedCart(line(43, 9)));

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 43, quantity: 2 }),
      409,
      'You can have up to 10 pairs of one size.',
    );
    expectNoWrites();
  });

  it('allows an increase up to exactly 10 pairs', async () => {
    cartReads(storedCart(line(43, 9)), storedCart(line(43, 10)));

    const cart = await addItem(USER_ID, { productId: PRODUCT_ID, size: 43, quantity: 1 });

    expect(updateOne.mock.calls[0]?.[1]).toEqual({ $set: { 'items.$.quantity': 10 } });
    expect(cart.items[0]?.canIncrease).toBe(false);
  });

  it('rejects a new line when the cart already has 20 lines', async () => {
    const full = storedCart(
      ...Array.from({ length: 20 }, (_, index) =>
        line(40, 1, `64b7f0c2a1b2c3d4e5f6${String(1000 + index)}`),
      ),
    );
    cartReads(full);

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
      409,
      'Your cart can hold up to 20 different items.',
    );
    expectNoWrites();
  });

  it('still increases an existing line in a full cart', async () => {
    const lines = Array.from({ length: 19 }, (_, index) =>
      line(40, 1, `64b7f0c2a1b2c3d4e5f6${String(1000 + index)}`),
    );
    cartReads(storedCart(...lines, line(40, 1)), storedCart(...lines, line(40, 2)));

    await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    expect(updateOne.mock.calls[0]?.[1]).toEqual({ $set: { 'items.$.quantity': 2 } });
  });

  it('only writes the new line if it is still absent and the cart is still not full', async () => {
    cartReads(storedCart(line(43, 1)), storedCart(line(43, 1), line(40, 1)));

    await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    const [filter] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({
      items: {
        $not: { $elemMatch: { product: new Types.ObjectId(PRODUCT_ID), size: 40 } },
      },
      'items.19': { $exists: false },
    });
  });

  it('only increases the quantity it read, so a concurrent change is not overwritten', async () => {
    cartReads(storedCart(line(40, 1)), storedCart(line(40, 2)));

    await addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 });

    const [filter] = updateOne.mock.calls[0] ?? [];
    expect(filter).toMatchObject({
      items: { $elemMatch: { product: new Types.ObjectId(PRODUCT_ID), size: 40, quantity: 1 } },
    });
  });

  it('rejects with 409 when a concurrent change updated the line first', async () => {
    cartReads(storedCart(line(40, 1)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 });

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
      409,
      'Your cart changed. Please try again.',
    );
  });

  it('rejects with 409 when a concurrent change added the same line first', async () => {
    cartReads(storedCart(line(43, 1)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 });

    await expectHttpError(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
      409,
      'Your cart changed. Please try again.',
    );
  });

  it('passes on a database failure while writing', async () => {
    cartReads(storedCart(line(43, 1)));
    updateOne.mockRejectedValue(new Error('write failed'));

    await expect(
      addItem(USER_ID, { productId: PRODUCT_ID, size: 40, quantity: 1 }),
    ).rejects.toThrow('write failed');
  });
});

describe('updateItemQuantity', () => {
  const key = { productId: PRODUCT_ID, size: '40' };

  it('sets the quantity of the matching line in the user’s cart', async () => {
    cartReads(storedCart(line(40, 1)), storedCart(line(40, 4)));

    const cart = await updateItemQuantity(USER_ID, key, 4);

    expect(updateOne).toHaveBeenCalledWith(
      {
        user: new Types.ObjectId(USER_ID),
        // The quantity read is part of the filter, so a concurrent change is never overwritten.
        items: {
          $elemMatch: { product: new Types.ObjectId(PRODUCT_ID), size: 40, quantity: 1 },
        },
      },
      { $set: { 'items.$.quantity': 4 } },
    );
    expect(cart.items[0]?.quantity).toBe(4);
    expect(cart.subtotal).toBe(4 * 8_500_000);
  });

  it('lets an over-stock line be lowered to what is in stock', async () => {
    cartReads(storedCart(line(41, 3)), storedCart(line(41, 2)));

    const cart = await updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '41' }, 2);

    expect(cart.items[0]?.status).toBe('available');
  });

  it('rejects a quantity above the stock without giving the stock count', async () => {
    cartReads(storedCart(line(41, 1)));

    await expectHttpError(
      updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '41' }, 3),
      409,
      "We don't have any more of EU 41 in stock.",
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('rejects a quantity above 10 even when more are in stock', async () => {
    cartReads(storedCart(line(43, 1)));

    await expectHttpError(
      updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '43' }, 11),
      409,
      'You can have up to 10 pairs of one size.',
    );
  });

  it('rejects a line that is not in the cart with 404', async () => {
    cartReads(storedCart(line(41, 1)));

    await expectHttpError(updateItemQuantity(USER_ID, key, 2), 404, 'Item not in your cart');
    expect(productFindById).not.toHaveBeenCalled();
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('rejects any line when the user has no cart', async () => {
    await expectHttpError(updateItemQuantity(USER_ID, key, 2), 404, 'Item not in your cart');
  });

  it.each([
    ['a malformed product ID', { productId: 'abc', size: '40' }],
    ['a non-numeric size', { productId: PRODUCT_ID, size: 'abc' }],
    ['a missing size', { productId: PRODUCT_ID }],
  ])('rejects %s with 404 without querying', async (_label, params) => {
    await expectHttpError(updateItemQuantity(USER_ID, params, 2), 404, 'Item not in your cart');
    expect(cartFindOne).not.toHaveBeenCalled();
  });

  it('rejects a change to a deleted product with 409', async () => {
    cartReads(storedCart(line(40, 1)));
    productQuery.lean.mockResolvedValue(null);

    await expectHttpError(
      updateItemQuantity(USER_ID, key, 2),
      409,
      'This shoe is no longer available. Remove it from your cart.',
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('rejects an increase on a sold-out size with 409', async () => {
    cartReads(storedCart(line(42, 1)));

    await expectHttpError(
      updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '42' }, 2),
      409,
      'EU 42 is sold out. Remove it from your cart.',
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('lets a sold-out line be lowered; it stays flagged and out of the subtotal', async () => {
    cartReads(storedCart(line(42, 3)), storedCart(line(42, 2)));

    const cart = await updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '42' }, 2);

    expect(updateOne.mock.calls[0]?.[1]).toEqual({ $set: { 'items.$.quantity': 2 } });
    expect(cart.items[0]).toMatchObject({ quantity: 2, status: 'sold-out' });
    expect(cart.subtotal).toBe(0);
  });

  it('lets an over-stock line be lowered by one even when it is still above the stock', async () => {
    // EU 41 has 2 left; the line holds 4 and is lowered to 3.
    cartReads(storedCart(line(41, 4)), storedCart(line(41, 3)));

    const cart = await updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '41' }, 3);

    expect(updateOne).toHaveBeenCalledWith(
      {
        user: new Types.ObjectId(USER_ID),
        items: {
          $elemMatch: { product: new Types.ObjectId(PRODUCT_ID), size: 41, quantity: 4 },
        },
      },
      { $set: { 'items.$.quantity': 3 } },
    );
    expect(cart.items[0]).toMatchObject({
      quantity: 3,
      status: 'exceeds-stock',
      canIncrease: false,
    });
    expect(cart.subtotal).toBe(0);
    expect(cart.itemCount).toBe(0);
    expect(cart.hasIssues).toBe(true);
  });

  it('keeps refusing increases on an over-stock line', async () => {
    cartReads(storedCart(line(41, 3)));

    await expectHttpError(
      updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '41' }, 4),
      409,
      "We don't have any more of EU 41 in stock.",
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('allows lowering a line that holds more than 10 pairs', async () => {
    cartReads(storedCart(line(43, 12)), storedCart(line(43, 10)));

    const cart = await updateItemQuantity(USER_ID, { productId: PRODUCT_ID, size: '43' }, 10);

    expect(cart.items[0]?.quantity).toBe(10);
  });

  it('still refuses to lower a line of a deleted product', async () => {
    cartReads(storedCart(line(40, 3)));
    productQuery.lean.mockResolvedValue(null);

    await expectHttpError(
      updateItemQuantity(USER_ID, key, 2),
      409,
      'This shoe is no longer available. Remove it from your cart.',
    );
    expect(updateOne).not.toHaveBeenCalled();
  });

  it('rejects with 409 when the line changed concurrently since it was read', async () => {
    cartReads(storedCart(line(40, 1)), storedCart(line(40, 3)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 });

    await expectHttpError(
      updateItemQuantity(USER_ID, key, 2),
      409,
      'Your cart changed. Please try again.',
    );
  });

  it('rejects with 404 when the line was removed concurrently', async () => {
    cartReads(storedCart(line(40, 1)));
    updateOne.mockResolvedValue({ matchedCount: 0, modifiedCount: 0, upsertedCount: 0 });

    await expectHttpError(updateItemQuantity(USER_ID, key, 2), 404, 'Item not in your cart');
  });
});

describe('removeItem', () => {
  it('pulls the product and size from the user’s cart and returns the rest', async () => {
    cartReads(storedCart(line(41, 1)));

    const cart = await removeItem(USER_ID, { productId: PRODUCT_ID, size: '40' });

    expect(updateOne).toHaveBeenCalledWith(
      { user: new Types.ObjectId(USER_ID) },
      { $pull: { items: { product: new Types.ObjectId(PRODUCT_ID), size: 40 } } },
    );
    expect(cart.items.map((item) => item.size)).toEqual([41]);
  });

  it('removes a deleted product without looking it up first', async () => {
    await removeItem(USER_ID, { productId: PRODUCT_ID, size: '40' });

    expect(productFindById).not.toHaveBeenCalled();
  });

  it('rejects a line that is not in the cart with 404', async () => {
    updateOne.mockResolvedValue({ matchedCount: 1, modifiedCount: 0, upsertedCount: 0 });

    await expectHttpError(
      removeItem(USER_ID, { productId: PRODUCT_ID, size: '40' }),
      404,
      'Item not in your cart',
    );
  });

  it('rejects malformed params with 404 without writing', async () => {
    await expectHttpError(
      removeItem(USER_ID, { productId: '{"$ne":null}', size: '40' }),
      404,
      'Item not in your cart',
    );
    expect(updateOne).not.toHaveBeenCalled();
  });
});
