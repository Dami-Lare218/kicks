import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';

import type { ProductDetail, ProductListQuery, ProductSummary } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

const listProductsService = jest.fn<(query: ProductListQuery) => Promise<ProductSummary[]>>();
const getProductBySlug = jest.fn<(slug: string) => Promise<ProductDetail | null>>();

jest.unstable_mockModule('../services/product-service.js', () => ({
  listProducts: listProductsService,
  getProductBySlug,
}));

// Load the code under test only after its dependencies are mocked.
const { getProduct, listProducts } = await import('./products-controller.js');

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
  getProductBySlug.mockReset();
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

interface FakeDetailResponse {
  status: jest.Mock<(code: number) => FakeDetailResponse>;
  json: jest.Mock<(body: unknown) => FakeDetailResponse>;
}

function fakeDetailResponse(): FakeDetailResponse {
  const res: FakeDetailResponse = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

async function runGetProduct(slug: string, res: FakeDetailResponse): Promise<void> {
  await getProduct(
    { params: { slug } } as unknown as Parameters<typeof getProduct>[0],
    res as unknown as Parameters<typeof getProduct>[1],
  );
}

/** Awaits a promise that is expected to reject and returns the rejection reason. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
}

const DETAIL: ProductDetail = {
  id: '4',
  name: 'Stride Runner 2',
  slug: 'stride-runner-2',
  price: 8_500_000,
  category: 'running',
  description: 'A light, cushioned road-running shoe for daily miles.',
  images: ['/images/products/stride-runner-2.jpg'],
  sizes: [
    { size: 40, inStock: true, lowStock: false },
    { size: 42, inStock: false, lowStock: false },
  ],
};

describe('getProduct controller', () => {
  it('looks the product up by the slug in the route parameters', async () => {
    getProductBySlug.mockResolvedValue(DETAIL);

    await runGetProduct('stride-runner-2', fakeDetailResponse());

    expect(getProductBySlug).toHaveBeenCalledWith('stride-runner-2');
  });

  it('responds 200 in the standard success format with the product', async () => {
    getProductBySlug.mockResolvedValue(DETAIL);
    const res = fakeDetailResponse();

    await runGetProduct('stride-runner-2', res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { product: DETAIL } });
  });

  it('rejects with a 404 "Product not found" HttpError for an unknown slug and sends nothing', async () => {
    getProductBySlug.mockResolvedValue(null);
    const res = fakeDetailResponse();

    const error = await rejectionOf(runGetProduct('no-such-shoe', res));

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, message: 'Product not found' });
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });

  it('rejects with the same 404 for a malformed slug, which the service reports as not found', async () => {
    getProductBySlug.mockResolvedValue(null);
    const res = fakeDetailResponse();

    const error = await rejectionOf(runGetProduct('Bad_Slug!', res));

    expect(getProductBySlug).toHaveBeenCalledWith('Bad_Slug!');
    expect(error).toMatchObject({ status: 404, message: 'Product not found' });
    expect(res.json).not.toHaveBeenCalled();
  });

  it('rejects with the service error, not a 404, and leaves the response to the error handler', async () => {
    getProductBySlug.mockRejectedValue(new Error('connection lost'));
    const res = fakeDetailResponse();

    const error = await rejectionOf(runGetProduct('stride-runner-2', res));

    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ message: 'connection lost' });
    expect(res.status).not.toHaveBeenCalled();
    expect(res.json).not.toHaveBeenCalled();
  });
});
