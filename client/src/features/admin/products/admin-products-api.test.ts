import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type {
  AdminProduct,
  AdminProductCreateInput,
  AdminProductRow,
  AdminProductUpdateInput,
} from '@kicks/shared';

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

const apiRequest = jest.fn<(path: string, options?: RequestOptions) => Promise<unknown>>();

jest.unstable_mockModule('@/lib/api-client', () => ({ apiRequest }));

// Load the code under test only after its dependencies are mocked.
const {
  archiveAdminProduct,
  createAdminProduct,
  fetchAdminProduct,
  fetchAdminProducts,
  restoreAdminProduct,
  updateAdminProduct,
  uploadProductImage,
} = await import('./admin-products-api');

const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60900';

const ROW: AdminProductRow = {
  id: PRODUCT_ID,
  name: 'Lagos Pacer',
  slug: 'lagos-pacer',
  category: 'running',
  price: 8_500_000,
  totalStock: 5,
  sizeCount: 2,
  soldOutSizes: 1,
  archived: false,
  updatedAt: '2026-12-12T09:00:00.000Z',
};

const PRODUCT: AdminProduct = {
  id: PRODUCT_ID,
  name: 'Lagos Pacer',
  slug: 'lagos-pacer',
  description: '',
  category: 'running',
  price: 8_500_000,
  images: [],
  variants: [
    { size: 40, stock: 5 },
    { size: 41, stock: 0 },
  ],
  heldBySize: [],
  archived: false,
  archivedAt: null,
  revision: 3,
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-12T09:00:00.000Z',
};

const DETAILS = {
  name: 'Lagos Pacer',
  description: '',
  category: 'running',
  price: 8_500_000,
  images: [],
  variants: [{ size: 40, stock: 5 }],
} as const;

beforeEach(() => {
  apiRequest.mockReset();
});

describe('fetchAdminProducts', () => {
  it('gets the list for the chosen status and returns its rows', async () => {
    apiRequest.mockResolvedValue({ products: [ROW] });

    await expect(fetchAdminProducts('archived')).resolves.toEqual([ROW]);
    expect(apiRequest).toHaveBeenCalledWith('/admin/products?status=archived', {});
  });

  it('passes the abort signal on, so a replaced request can be cancelled', async () => {
    apiRequest.mockResolvedValue({ products: [] });
    const controller = new AbortController();

    await fetchAdminProducts('active', controller.signal);

    expect(apiRequest).toHaveBeenCalledWith('/admin/products?status=active', {
      signal: controller.signal,
    });
  });
});

describe('fetchAdminProduct', () => {
  it('gets one product by an encoded ID', async () => {
    apiRequest.mockResolvedValue({ product: PRODUCT });

    await expect(fetchAdminProduct(PRODUCT_ID)).resolves.toEqual(PRODUCT);
    await fetchAdminProduct('a/b');

    expect(apiRequest).toHaveBeenNthCalledWith(1, `/admin/products/${PRODUCT_ID}`, {});
    expect(apiRequest).toHaveBeenNthCalledWith(2, '/admin/products/a%2Fb', {});
  });
});

describe('createAdminProduct', () => {
  it('posts the checked input and returns the created product', async () => {
    apiRequest.mockResolvedValue({ product: PRODUCT });
    const input: AdminProductCreateInput = {
      ...DETAILS,
      slug: 'lagos-pacer',
      variants: [...DETAILS.variants],
      images: [],
    };

    await expect(createAdminProduct(input)).resolves.toEqual(PRODUCT);
    expect(apiRequest).toHaveBeenCalledWith('/admin/products', { method: 'POST', body: input });
  });
});

describe('updateAdminProduct', () => {
  it('puts the edit, with its revision and loaded stock, and never a slug', async () => {
    apiRequest.mockResolvedValue({ product: PRODUCT });
    const input: AdminProductUpdateInput = {
      ...DETAILS,
      variants: [...DETAILS.variants],
      images: [],
      revision: 3,
      expectedVariants: [{ size: 40, stock: 5 }],
    };

    await expect(updateAdminProduct(PRODUCT_ID, input)).resolves.toEqual(PRODUCT);
    expect(apiRequest).toHaveBeenCalledWith(`/admin/products/${PRODUCT_ID}`, {
      method: 'PUT',
      body: input,
    });
    expect(apiRequest.mock.calls[0]?.[1]?.body).not.toHaveProperty('slug');
  });
});

describe('archiveAdminProduct and restoreAdminProduct', () => {
  it('posts to the archive route and returns the archived product', async () => {
    const archived = { ...PRODUCT, archived: true, revision: 4 };
    apiRequest.mockResolvedValue({ product: archived });

    await expect(archiveAdminProduct(PRODUCT_ID)).resolves.toEqual(archived);
    expect(apiRequest).toHaveBeenCalledWith(`/admin/products/${PRODUCT_ID}/archive`, {
      method: 'POST',
    });
  });

  it('posts to the restore route and returns the restored product', async () => {
    apiRequest.mockResolvedValue({ product: PRODUCT });

    await expect(restoreAdminProduct(PRODUCT_ID)).resolves.toEqual(PRODUCT);
    expect(apiRequest).toHaveBeenCalledWith(`/admin/products/${PRODUCT_ID}/restore`, {
      method: 'POST',
    });
  });

  it('never calls a delete route', async () => {
    apiRequest.mockResolvedValue({ product: PRODUCT });

    await archiveAdminProduct(PRODUCT_ID);
    await restoreAdminProduct(PRODUCT_ID);

    for (const [, options] of apiRequest.mock.calls) {
      expect(options?.method).not.toBe('DELETE');
    }
  });
});

describe('uploadProductImage', () => {
  it('sends the file as multipart field "image" and returns only the URL', async () => {
    const url = 'https://res.cloudinary.com/kicks/image/upload/v1/kicks/products/abc.jpg';
    apiRequest.mockResolvedValue({
      url,
      publicId: 'kicks/products/abc',
      format: 'jpg',
      width: 900,
      height: 900,
      bytes: 1000,
    });
    const file = new File([new Uint8Array([0xff, 0xd8, 0xff])], 'shoe.jpg', {
      type: 'image/jpeg',
    });

    await expect(uploadProductImage(file)).resolves.toBe(url);

    const [path, options] = apiRequest.mock.calls[0] ?? [];
    expect(path).toBe('/admin/product-images');
    expect(options?.method).toBe('POST');
    expect(options?.body).toBeInstanceOf(FormData);
    expect((options?.body as FormData).get('image')).toBeInstanceOf(File);
    expect(options).not.toHaveProperty('signal');
  });

  it('passes the abort signal on, so leaving the page cancels the upload', async () => {
    apiRequest.mockResolvedValue({ url: 'x' });
    const controller = new AbortController();
    const file = new File(['x'], 'shoe.png', { type: 'image/png' });

    await uploadProductImage(file, controller.signal);

    expect(apiRequest.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });
});
