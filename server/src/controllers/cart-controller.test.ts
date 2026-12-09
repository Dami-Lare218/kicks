import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';

import type { AddCartItemInput, Cart, PublicUser } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

type ItemParams = { productId?: unknown; size?: unknown };

const getCartService = jest.fn<(userId: string) => Promise<Cart>>();
const addItem = jest.fn<(userId: string, input: AddCartItemInput) => Promise<Cart>>();
const updateItemQuantity =
  jest.fn<(userId: string, params: ItemParams, quantity: number) => Promise<Cart>>();
const removeItem = jest.fn<(userId: string, params: ItemParams) => Promise<Cart>>();

jest.unstable_mockModule('../services/cart-service.js', () => ({
  getCart: getCartService,
  addItem,
  updateItemQuantity,
  removeItem,
}));

// Load the code under test only after its dependencies are mocked.
const { addCartItem, getCart, removeCartItem, updateCartItem } =
  await import('./cart-controller.js');

interface FakeResponse {
  status: jest.Mock<(code: number) => FakeResponse>;
  json: jest.Mock<(body: unknown) => FakeResponse>;
}

function fakeResponse(): FakeResponse {
  const res: FakeResponse = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

interface FakeRequestInit {
  user?: PublicUser;
  body?: unknown;
  params?: Record<string, string>;
}

function fakeRequest({ user, body = {}, params = {} }: FakeRequestInit): Request {
  return { ...(user ? { user } : {}), body, params } as unknown as Request;
}

/** Runs a controller with loosely typed fakes, as Express would call it. */
async function run(
  handler: (req: never, res: never) => Promise<void>,
  req: Request,
  res: FakeResponse,
): Promise<void> {
  await handler(req as never, res as never);
}

const CUSTOMER: PublicUser = {
  id: '64b7f0c2a1b2c3d4e5f60001',
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};

const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';

const CART: Cart = {
  items: [
    {
      productId: PRODUCT_ID,
      size: 40,
      quantity: 2,
      product: { name: 'Stride Runner 2', slug: 'stride-runner-2' },
      unitPrice: 8_500_000,
      lineTotal: 17_000_000,
      status: 'available',
      canIncrease: true,
      lowStock: false,
      heldQuantity: 0,
      heldOrderId: null,
    },
  ],
  itemCount: 2,
  subtotal: 17_000_000,
  hasIssues: false,
};

const EMPTY_CART: Cart = { items: [], itemCount: 0, subtotal: 0, hasIssues: false };

beforeEach(() => {
  getCartService.mockReset();
  addItem.mockReset();
  updateItemQuantity.mockReset();
  removeItem.mockReset();
});

describe('getCart controller', () => {
  it('responds 200 with the signed-in user’s cart in the standard format', async () => {
    getCartService.mockResolvedValue(CART);
    const res = fakeResponse();

    await run(getCart, fakeRequest({ user: CUSTOMER }), res);

    expect(getCartService).toHaveBeenCalledWith(CUSTOMER.id);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: CART } });
  });

  it('returns an empty cart for a user who has none', async () => {
    getCartService.mockResolvedValue(EMPTY_CART);
    const res = fakeResponse();

    await run(getCart, fakeRequest({ user: CUSTOMER }), res);

    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: EMPTY_CART } });
  });

  it('rejects with 401 when no user is signed in, without calling the service', async () => {
    const res = fakeResponse();

    await expect(run(getCart, fakeRequest({}), res)).rejects.toMatchObject({
      status: 401,
      message: 'Please log in to continue',
    });
    expect(getCartService).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes on a service failure for the error handler', async () => {
    getCartService.mockRejectedValue(new Error('connection lost'));

    await expect(run(getCart, fakeRequest({ user: CUSTOMER }), fakeResponse())).rejects.toThrow(
      'connection lost',
    );
  });
});

describe('addCartItem controller', () => {
  const body: AddCartItemInput = { productId: PRODUCT_ID, size: 40, quantity: 1 };

  it('adds the validated body to the signed-in user’s cart and responds 200', async () => {
    addItem.mockResolvedValue(CART);
    const res = fakeResponse();

    await run(addCartItem, fakeRequest({ user: CUSTOMER, body }), res);

    expect(addItem).toHaveBeenCalledWith(CUSTOMER.id, body);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: CART } });
  });

  it('always uses the authenticated user, never a user ID sent in the body', async () => {
    addItem.mockResolvedValue(CART);
    const sneaky = {
      ...body,
      user: '64b7f0c2a1b2c3d4e5f60999',
      userId: '64b7f0c2a1b2c3d4e5f60999',
    };

    await run(addCartItem, fakeRequest({ user: CUSTOMER, body: sneaky }), fakeResponse());

    expect(addItem.mock.calls[0]?.[0]).toBe(CUSTOMER.id);
  });

  it('works the same for an admin, scoped to their own ID', async () => {
    addItem.mockResolvedValue(CART);
    const admin: PublicUser = { ...CUSTOMER, id: '64b7f0c2a1b2c3d4e5f60002', role: 'admin' };

    await run(addCartItem, fakeRequest({ user: admin, body }), fakeResponse());

    expect(addItem).toHaveBeenCalledWith(admin.id, body);
  });

  it('rejects with 401 when no user is signed in', async () => {
    await expect(run(addCartItem, fakeRequest({ body }), fakeResponse())).rejects.toMatchObject({
      status: 401,
    });
    expect(addItem).not.toHaveBeenCalled();
  });

  it.each([
    [
      'a size validation error',
      new HttpError(400, 'Validation failed', { size: ['This shoe is not made in that size'] }),
    ],
    ['a stock conflict', new HttpError(409, "We don't have any more of EU 40 in stock.")],
    ['a sold-out size', new HttpError(409, 'EU 42 is sold out.')],
    ['a missing product', new HttpError(404, 'Product not found')],
  ])('passes on %s without responding', async (_label, error) => {
    addItem.mockRejectedValue(error);
    const res = fakeResponse();

    await expect(run(addCartItem, fakeRequest({ user: CUSTOMER, body }), res)).rejects.toBe(error);
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});

describe('updateCartItem controller', () => {
  const params = { productId: PRODUCT_ID, size: '40' };

  it('sets the quantity on the line named in the path and responds 200', async () => {
    updateItemQuantity.mockResolvedValue(CART);
    const res = fakeResponse();

    await run(updateCartItem, fakeRequest({ user: CUSTOMER, params, body: { quantity: 2 } }), res);

    expect(updateItemQuantity).toHaveBeenCalledWith(CUSTOMER.id, params, 2);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: CART } });
  });

  it('passes a decrease straight to the service, which decides what is allowed', async () => {
    const overStock: Cart = {
      ...CART,
      items: CART.items.map((item) => ({ ...item, quantity: 2, status: 'exceeds-stock' as const })),
      itemCount: 0,
      subtotal: 0,
      hasIssues: true,
    };
    updateItemQuantity.mockResolvedValue(overStock);
    const res = fakeResponse();

    await run(updateCartItem, fakeRequest({ user: CUSTOMER, params, body: { quantity: 2 } }), res);

    expect(updateItemQuantity).toHaveBeenCalledWith(CUSTOMER.id, params, 2);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: overStock } });
  });

  it('rejects with 401 when no user is signed in', async () => {
    await expect(
      run(updateCartItem, fakeRequest({ params, body: { quantity: 2 } }), fakeResponse()),
    ).rejects.toMatchObject({ status: 401 });
    expect(updateItemQuantity).not.toHaveBeenCalled();
  });

  it.each([
    ['a line that is not in the cart', new HttpError(404, 'Item not in your cart')],
    ['a stock conflict', new HttpError(409, "We don't have any more of EU 40 in stock.")],
    [
      'a deleted product',
      new HttpError(409, 'This shoe is no longer available. Remove it from your cart.'),
    ],
    ['a concurrent change', new HttpError(409, 'Your cart changed. Please try again.')],
  ])('passes on %s', async (_label, error) => {
    updateItemQuantity.mockRejectedValue(error);

    await expect(
      run(
        updateCartItem,
        fakeRequest({ user: CUSTOMER, params, body: { quantity: 2 } }),
        fakeResponse(),
      ),
    ).rejects.toBe(error);
  });
});

describe('removeCartItem controller', () => {
  const params = { productId: PRODUCT_ID, size: '40' };

  it('removes the line named in the path and responds 200 with the rest of the cart', async () => {
    removeItem.mockResolvedValue(EMPTY_CART);
    const res = fakeResponse();

    await run(removeCartItem, fakeRequest({ user: CUSTOMER, params }), res);

    expect(removeItem).toHaveBeenCalledWith(CUSTOMER.id, params);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { cart: EMPTY_CART } });
  });

  it('rejects with 401 when no user is signed in', async () => {
    await expect(
      run(removeCartItem, fakeRequest({ params }), fakeResponse()),
    ).rejects.toMatchObject({
      status: 401,
    });
    expect(removeItem).not.toHaveBeenCalled();
  });

  it('passes on a 404 for a line that is not in the user’s cart', async () => {
    const error = new HttpError(404, 'Item not in your cart');
    removeItem.mockRejectedValue(error);

    await expect(
      run(removeCartItem, fakeRequest({ user: CUSTOMER, params }), fakeResponse()),
    ).rejects.toBe(error);
  });

  it('passes on a service failure', async () => {
    removeItem.mockRejectedValue(new Error('write failed'));

    await expect(
      run(removeCartItem, fakeRequest({ user: CUSTOMER, params }), fakeResponse()),
    ).rejects.toThrow('write failed');
  });
});
