import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { OrderListResult, OrderSummary } from '@kicks/shared';

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

const apiRequest = jest.fn<(path: string, options?: RequestOptions) => Promise<unknown>>();

jest.unstable_mockModule('@/lib/api-client', () => ({ apiRequest }));

// Load the code under test only after its dependencies are mocked.
const { fetchOrders } = await import('./orders-api');

const SUMMARY: OrderSummary = {
  id: '64b7f0c2a1b2c3d4e5f60900',
  number: 'E5F60900',
  placedAt: '2026-12-12T09:00:00.000Z',
  total: 8_500_000,
  currency: 'NGN',
  paymentMethod: 'flutterwave',
  paymentStatus: 'paid',
  status: 'paid',
  itemCount: 2,
};

beforeEach(() => {
  apiRequest.mockReset();
});

describe('fetchOrders', () => {
  it('gets /orders and returns the orders from the response data', async () => {
    const result: OrderListResult = { orders: [SUMMARY] };
    apiRequest.mockResolvedValue(result);

    await expect(fetchOrders()).resolves.toEqual([SUMMARY]);
    expect(apiRequest).toHaveBeenCalledWith('/orders', {});
  });

  it('passes the abort signal on, so a replaced request can be cancelled', async () => {
    apiRequest.mockResolvedValue({ orders: [] });
    const controller = new AbortController();

    await fetchOrders(controller.signal);

    expect(apiRequest).toHaveBeenCalledWith('/orders', { signal: controller.signal });
  });

  it('passes on an API failure for the page to show its error state', async () => {
    apiRequest.mockRejectedValue(new Error('We couldn’t reach Kicks.'));

    await expect(fetchOrders()).rejects.toThrow('We couldn’t reach Kicks.');
  });
});
