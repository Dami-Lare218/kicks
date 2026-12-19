import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Types } from 'mongoose';

import type { DetailedProduct, ListedProduct } from './product-service.js';

/** The chained Mongoose query: find().select().sort().limit().lean(). */
interface QueryChain {
  select: jest.Mock<(fields: string) => QueryChain>;
  sort: jest.Mock<(spec: Record<string, 1 | -1>) => QueryChain>;
  limit: jest.Mock<(count: number) => QueryChain>;
  lean: jest.Mock<() => Promise<ListedProduct[]>>;
}

const chain: QueryChain = {
  select: jest.fn(),
  sort: jest.fn(),
  limit: jest.fn(),
  lean: jest.fn(),
};
const find = jest.fn<(filter: Record<string, unknown>) => QueryChain>();

/** The chained Mongoose query: findOne().select().lean(). */
interface DetailQueryChain {
  select: jest.Mock<(fields: string) => DetailQueryChain>;
  lean: jest.Mock<() => Promise<DetailedProduct | null>>;
}

const detailChain: DetailQueryChain = { select: jest.fn(), lean: jest.fn() };
const findOne = jest.fn<(filter: Record<string, unknown>) => DetailQueryChain>();

jest.unstable_mockModule('../models/product.js', () => ({ Product: { find, findOne } }));

// Load the code under test only after its dependencies are mocked.
const { getProductBySlug, listProducts, MAX_LISTED_PRODUCTS, toProductDetail, toProductSummary } =
  await import('./product-service.js');

function listedProduct(overrides: Partial<ListedProduct> = {}): ListedProduct {
  return {
    _id: new Types.ObjectId('64b7f0c2a1b2c3d4e5f60718'),
    name: 'Stride Runner 2',
    slug: 'stride-runner-2',
    price: 8_500_000,
    category: 'running',
    imageUrl: '/images/products/stride-runner-2.jpg',
    variants: [
      { size: 42, stock: 0 },
      { size: 40, stock: 3 },
      { size: 41, stock: 1 },
    ],
    ...overrides,
  };
}

beforeEach(() => {
  find.mockReset();
  find.mockReturnValue(chain);
  chain.select.mockReset();
  chain.select.mockReturnValue(chain);
  chain.sort.mockReset();
  chain.sort.mockReturnValue(chain);
  chain.limit.mockReset();
  chain.limit.mockReturnValue(chain);
  chain.lean.mockReset();
  chain.lean.mockResolvedValue([]);
  findOne.mockReset();
  findOne.mockReturnValue(detailChain);
  detailChain.select.mockReset();
  detailChain.select.mockReturnValue(detailChain);
  detailChain.lean.mockReset();
  detailChain.lean.mockResolvedValue(null);
});

describe('listProducts', () => {
  it('queries every product when no category is given', async () => {
    await listProducts({ sort: 'newest' });

    expect(find).toHaveBeenCalledWith({ archived: { $ne: true } });
  });

  it('filters by the requested category', async () => {
    await listProducts({ category: 'basketball', sort: 'newest' });

    expect(find).toHaveBeenCalledWith({ archived: { $ne: true }, category: 'basketball' });
  });

  it('sorts newest first by creation date, with the id as a stable tie-break', async () => {
    await listProducts({ sort: 'newest' });

    expect(chain.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  });

  it('sorts by price ascending for price-asc', async () => {
    await listProducts({ sort: 'price-asc' });

    expect(chain.sort).toHaveBeenCalledWith({ price: 1, _id: 1 });
  });

  it('sorts by price descending for price-desc', async () => {
    await listProducts({ category: 'running', sort: 'price-desc' });

    expect(find).toHaveBeenCalledWith({ archived: { $ne: true }, category: 'running' });
    expect(chain.sort).toHaveBeenCalledWith({ price: -1, _id: -1 });
  });

  it('selects only the listing fields, never the description', async () => {
    await listProducts({ sort: 'newest' });

    const fields = chain.select.mock.calls[0]?.[0] ?? '';
    expect(fields.split(' ').sort()).toEqual(
      ['category', 'imageUrl', 'name', 'price', 'slug', 'variants'].sort(),
    );
    expect(fields).not.toContain('description');
  });

  it('caps the listing at the maximum number of products and reads lean documents', async () => {
    await listProducts({ sort: 'newest' });

    expect(MAX_LISTED_PRODUCTS).toBe(100);
    expect(chain.limit).toHaveBeenCalledWith(100);
    expect(chain.lean).toHaveBeenCalledTimes(1);
  });

  it('returns the products as summaries, in the order the database returned them', async () => {
    chain.lean.mockResolvedValue([
      listedProduct({ _id: new Types.ObjectId('64b7f0c2a1b2c3d4e5f60001'), slug: 'b-shoe' }),
      listedProduct({ _id: new Types.ObjectId('64b7f0c2a1b2c3d4e5f60002'), slug: 'a-shoe' }),
    ]);

    const products = await listProducts({ sort: 'price-asc' });

    expect(products.map((product) => product.slug)).toEqual(['b-shoe', 'a-shoe']);
    expect(products.map((product) => product.id)).toEqual([
      '64b7f0c2a1b2c3d4e5f60001',
      '64b7f0c2a1b2c3d4e5f60002',
    ]);
  });

  it('returns an empty list when nothing matches', async () => {
    await expect(listProducts({ category: 'training', sort: 'newest' })).resolves.toEqual([]);
  });

  it('passes a database failure on to the caller', async () => {
    chain.lean.mockRejectedValue(new Error('connection lost'));

    await expect(listProducts({ sort: 'newest' })).rejects.toThrow('connection lost');
  });
});

describe('toProductSummary', () => {
  it('maps a product to the public card shape', () => {
    expect(toProductSummary(listedProduct())).toEqual({
      id: '64b7f0c2a1b2c3d4e5f60718',
      name: 'Stride Runner 2',
      slug: 'stride-runner-2',
      price: 8_500_000,
      category: 'running',
      imageUrl: '/images/products/stride-runner-2.jpg',
      sizes: [
        { size: 40, inStock: true },
        { size: 41, inStock: true },
        { size: 42, inStock: false },
      ],
    });
  });

  it('sorts sizes in ascending order', () => {
    const summary = toProductSummary(listedProduct());

    expect(summary.sizes.map((size) => size.size)).toEqual([40, 41, 42]);
  });

  it('marks a size in stock only when its stock is above zero', () => {
    const summary = toProductSummary(
      listedProduct({
        variants: [
          { size: 39, stock: 1 },
          { size: 40, stock: 0 },
        ],
      }),
    );

    expect(summary.sizes).toEqual([
      { size: 39, inStock: true },
      { size: 40, inStock: false },
    ]);
  });

  it('marks every size sold out for a product with no stock', () => {
    const summary = toProductSummary(
      listedProduct({
        variants: [
          { size: 44, stock: 0 },
          { size: 43, stock: 0 },
        ],
      }),
    );

    expect(summary.sizes.every((size) => !size.inStock)).toBe(true);
  });

  it('never exposes stock counts', () => {
    const summary = toProductSummary(listedProduct());

    expect(JSON.stringify(summary)).not.toContain('stock');
    expect(summary).not.toHaveProperty('variants');
  });

  it('returns no sizes for a product without variants', () => {
    expect(toProductSummary(listedProduct({ variants: [] })).sizes).toEqual([]);
  });

  it('leaves imageUrl out when the product has no image', () => {
    expect(toProductSummary(listedProduct({ imageUrl: null }))).not.toHaveProperty('imageUrl');
  });

  it('does not reorder the original variants array', () => {
    const product = listedProduct();

    toProductSummary(product);

    expect(product.variants.map((variant) => variant.size)).toEqual([42, 40, 41]);
  });
});

function detailedProduct(overrides: Partial<DetailedProduct> = {}): DetailedProduct {
  return {
    ...listedProduct(),
    description: 'A light, cushioned road-running shoe for daily miles.',
    images: ['/images/categories/running.jpg'],
    ...overrides,
  };
}

describe('getProductBySlug', () => {
  it('finds the product by its exact slug and returns the public detail', async () => {
    detailChain.lean.mockResolvedValue(detailedProduct());

    const product = await getProductBySlug('stride-runner-2');

    expect(findOne).toHaveBeenCalledWith({ archived: { $ne: true }, slug: 'stride-runner-2' });
    expect(product).toMatchObject({
      id: '64b7f0c2a1b2c3d4e5f60718',
      slug: 'stride-runner-2',
      name: 'Stride Runner 2',
    });
  });

  it('selects only the detail fields and reads a lean document', async () => {
    await getProductBySlug('stride-runner-2');

    const fields = detailChain.select.mock.calls[0]?.[0] ?? '';
    expect(fields.split(' ').sort()).toEqual(
      ['category', 'description', 'imageUrl', 'images', 'name', 'price', 'slug', 'variants'].sort(),
    );
    expect(detailChain.lean).toHaveBeenCalledTimes(1);
  });

  it('returns null when no product has the slug', async () => {
    detailChain.lean.mockResolvedValue(null);

    await expect(getProductBySlug('no-such-shoe')).resolves.toBeNull();
  });

  it.each([
    ['upper-case letters', 'Stride-Runner-2'],
    ['punctuation', 'Bad_Slug!'],
    ['a space', 'stride runner'],
    ['a MongoDB operator', '$ne'],
    ['an empty slug', ''],
    ['an over-long slug', 'a'.repeat(101)],
  ])('returns null for %s without querying the database', async (_label, slug) => {
    await expect(getProductBySlug(slug)).resolves.toBeNull();

    expect(findOne).not.toHaveBeenCalled();
  });

  it('passes a database failure on to the caller', async () => {
    detailChain.lean.mockRejectedValue(new Error('connection lost'));

    await expect(getProductBySlug('stride-runner-2')).rejects.toThrow('connection lost');
  });
});

describe('toProductDetail', () => {
  it('maps a product to the public detail shape', () => {
    expect(toProductDetail(detailedProduct())).toEqual({
      id: '64b7f0c2a1b2c3d4e5f60718',
      name: 'Stride Runner 2',
      slug: 'stride-runner-2',
      price: 8_500_000,
      category: 'running',
      description: 'A light, cushioned road-running shoe for daily miles.',
      images: ['/images/products/stride-runner-2.jpg', '/images/categories/running.jpg'],
      sizes: [
        { size: 40, inStock: true, lowStock: true },
        { size: 41, inStock: true, lowStock: true },
        { size: 42, inStock: false, lowStock: false },
      ],
    });
  });

  it('puts the main photo first, before the extra images', () => {
    const detail = toProductDetail(
      detailedProduct({
        imageUrl: '/images/products/main.jpg',
        images: ['/images/products/side.jpg', '/images/products/top.jpg'],
      }),
    );

    expect(detail.images).toEqual([
      '/images/products/main.jpg',
      '/images/products/side.jpg',
      '/images/products/top.jpg',
    ]);
  });

  it('removes duplicate images, keeping the first occurrence', () => {
    const detail = toProductDetail(
      detailedProduct({
        imageUrl: '/images/products/main.jpg',
        images: [
          '/images/products/side.jpg',
          '/images/products/main.jpg',
          '/images/products/side.jpg',
        ],
      }),
    );

    expect(detail.images).toEqual(['/images/products/main.jpg', '/images/products/side.jpg']);
  });

  it('drops blank image paths', () => {
    const detail = toProductDetail(
      detailedProduct({ imageUrl: '/images/products/main.jpg', images: ['', '   '] }),
    );

    expect(detail.images).toEqual(['/images/products/main.jpg']);
  });

  it('uses the extra images when there is no main photo', () => {
    const detail = toProductDetail(
      detailedProduct({ imageUrl: null, images: ['/images/products/side.jpg'] }),
    );

    expect(detail.images).toEqual(['/images/products/side.jpg']);
  });

  it('returns no images when the product has none, including a document without the field', () => {
    expect(toProductDetail(detailedProduct({ imageUrl: null, images: [] })).images).toEqual([]);
    expect(toProductDetail(detailedProduct({ imageUrl: null, images: undefined })).images).toEqual(
      [],
    );
  });

  it('sorts sizes in ascending order without reordering the original variants', () => {
    const product = detailedProduct();

    const detail = toProductDetail(product);

    expect(detail.sizes.map((size) => size.size)).toEqual([40, 41, 42]);
    expect(product.variants.map((variant) => variant.size)).toEqual([42, 40, 41]);
  });

  it.each([
    { stock: 0, inStock: false, lowStock: false },
    { stock: 1, inStock: true, lowStock: true },
    { stock: 2, inStock: true, lowStock: true },
    { stock: 3, inStock: true, lowStock: true },
    { stock: 4, inStock: true, lowStock: false },
    { stock: 25, inStock: true, lowStock: false },
  ])(
    'with $stock pairs left, reports inStock $inStock and lowStock $lowStock',
    ({ stock, inStock, lowStock }) => {
      const detail = toProductDetail(detailedProduct({ variants: [{ size: 42, stock }] }));

      expect(detail.sizes).toEqual([{ size: 42, inStock, lowStock }]);
    },
  );

  it('never exposes exact stock counts or the raw variants', () => {
    const detail = toProductDetail(
      detailedProduct({
        variants: [
          { size: 40, stock: 2 },
          { size: 41, stock: 17 },
        ],
      }),
    );

    expect(detail).not.toHaveProperty('variants');
    for (const size of detail.sizes) {
      expect(Object.keys(size).sort()).toEqual(['inStock', 'lowStock', 'size']);
    }
    const serialised = JSON.stringify(detail);
    expect(serialised).not.toContain('"stock"');
    expect(serialised).not.toContain('17');
  });

  it('uses an empty description when the product has none', () => {
    expect(toProductDetail(detailedProduct({ description: undefined })).description).toBe('');
    expect(toProductDetail(detailedProduct({ description: null })).description).toBe('');
  });

  it('returns no sizes for a product without variants', () => {
    expect(toProductDetail(detailedProduct({ variants: [] })).sizes).toEqual([]);
  });
});
