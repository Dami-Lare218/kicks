import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';

import type { OrderSummary, PublicUser } from '@kicks/shared';

const listOrdersForUser = jest.fn<(userId: string) => Promise<OrderSummary[]>>();

jest.unstable_mockModule('../services/order-service.js', () => ({
  listOrdersForUser,
  getOrderForUser: jest.fn(),
  placeOrder: jest.fn(),
  verifyOrderPayment: jest.fn(),
}));

// Load the code under test only after its dependencies are mocked.
const { listOrders } = await import('./orders-controller.js');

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
  query?: Record<string, string>;
  body?: unknown;
  params?: Record<string, string>;
}

function fakeRequest({ user, query = {}, body = {}, params = {} }: FakeRequestInit): Request {
  return { ...(user ? { user } : {}), query, body, params } as unknown as Request;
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

const OTHER_USER_ID = '64b7f0c2a1b2c3d4e5f60002';

const SUMMARY: OrderSummary = {
  id: '64b7f0c2a1b2c3d4e5f60900',
  number: 'E5F60900',
  placedAt: '2026-12-12T09:00:00.000Z',
  total: 8_500_000,
  currency: 'NGN',
  paymentMethod: 'cod',
  paymentStatus: 'pending',
  status: 'pending',
  itemCount: 1,
};

beforeEach(() => {
  listOrdersForUser.mockReset();
});

describe('listOrders controller', () => {
  it('responds 200 with the signed-in customer’s orders in the standard format', async () => {
    listOrdersForUser.mockResolvedValue([SUMMARY]);
    const res = fakeResponse();

    await run(listOrders, fakeRequest({ user: CUSTOMER }), res);

    expect(listOrdersForUser).toHaveBeenCalledWith(CUSTOMER.id);
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { orders: [SUMMARY] } });
  });

  it('responds 200 with an empty list for a customer with no orders', async () => {
    listOrdersForUser.mockResolvedValue([]);
    const res = fakeResponse();

    await run(listOrders, fakeRequest({ user: CUSTOMER }), res);

    expect(res.json).toHaveBeenCalledWith({ success: true, data: { orders: [] } });
  });

  it('ignores a user ID in the query, body or params and lists only the signed-in customer', async () => {
    listOrdersForUser.mockResolvedValue([]);

    await run(
      listOrders,
      fakeRequest({
        user: CUSTOMER,
        query: { user: OTHER_USER_ID, userId: OTHER_USER_ID },
        body: { userId: OTHER_USER_ID },
        params: { userId: OTHER_USER_ID },
      }),
      fakeResponse(),
    );

    expect(listOrdersForUser).toHaveBeenCalledTimes(1);
    expect(listOrdersForUser).toHaveBeenCalledWith(CUSTOMER.id);
  });

  it('rejects with 401 when no user is signed in, without calling the service', async () => {
    const res = fakeResponse();

    await expect(run(listOrders, fakeRequest({}), res)).rejects.toMatchObject({
      status: 401,
      message: 'Please log in to continue',
    });
    expect(listOrdersForUser).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('passes on a service failure for the error handler', async () => {
    listOrdersForUser.mockRejectedValue(new Error('connection lost'));
    const res = fakeResponse();

    await expect(run(listOrders, fakeRequest({ user: CUSTOMER }), res)).rejects.toThrow(
      'connection lost',
    );
    expect(res.json).not.toHaveBeenCalled();
  });
});
