import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';

import type { ProductListQuery, ProductSummary } from '@kicks/shared';

const listProductsService = jest.fn<(query: ProductListQuery) => Promise<ProductSummary[]>>();

jest.unstable_mockModule('../services/product-service.js', () => ({
  listProducts: listProductsService,
}));

// Load the code under test only after its dependencies are mocked.
const { listProducts } = await import('./products-controller.js');

interface FakeResponse {
  locals: { query: ProductListQuery };
  status: jest.Mock<(code: number) => FakeResponse>;
  json: jest.Mock<(body: unknown) => FakeResponse>;
}

function fakeResponse(query: ProductListQuery): FakeResponse {
  const res: FakeResponse = { locals: { query }, status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

async function run(res: FakeResponse): Promise<void> {
  await listProducts(
    {} as unknown as Request,
    res as unknown as Parameters<typeof listProducts>[1],
  );
}

const PRODUCT: ProductSummary = {
  id: '1',
  name: 'Ikoyi Low',
  slug: 'ikoyi-low',
  price: 6_200_000,
  category: 'lifestyle',
  imageUrl: '/images/products/ikoyi-low.jpg',
  sizes: [{ size: 42, inStock: true }],
};

beforeEach(() => {
  listProductsService.mockReset();
});

describe('listProducts controller', () => {
  it('passes the validated query from res.locals to the service', async () => {
    listProductsService.mockResolvedValue([]);
    const query: ProductListQuery = { category: 'lifestyle', sort: 'price-desc' };

    await run(fakeResponse(query));

    expect(listProductsService).toHaveBeenCalledWith(query);
  });

  it('responds 200 in the standard success format with the products', async () => {
    listProductsService.mockResolvedValue([PRODUCT]);
    const res = fakeResponse({ sort: 'newest' });

    await run(res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { products: [PRODUCT] } });
  });

  it('responds 200 with an empty list when nothing matches', async () => {
    listProductsService.mockResolvedValue([]);
    const res = fakeResponse({ category: 'training', sort: 'newest' });

    await run(res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { products: [] } });
  });

  it('rejects with the service error and sends no response, leaving it to the error handler', async () => {
    listProductsService.mockRejectedValue(new Error('connection lost'));
    const res = fakeResponse({ sort: 'newest' });

    await expect(run(res)).rejects.toThrow('connection lost');
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
