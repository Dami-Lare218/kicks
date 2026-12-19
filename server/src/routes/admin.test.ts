import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';

import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import express from 'express';

import type { AdminProduct, PublicUser } from '@kicks/shared';

/**
 * HTTP-level tests of the admin router: the real `requireAuth`, `requireAdmin`,
 * validation, controllers and error handler on a local Express server. Only the
 * token check, the user lookup and the product service are mocked, so no
 * database is touched.
 */

const verifyToken = jest.fn<(token: string) => string | null>();
const getUserById = jest.fn<(id: string) => Promise<PublicUser | null>>();

jest.unstable_mockModule('../services/token-service.js', () => ({ verifyToken }));
jest.unstable_mockModule('../services/auth-service.js', () => ({ getUserById }));

const PRODUCT_ID = '64b7f0c2a1b2c3d4e5f60718';

const PRODUCT: AdminProduct = {
  id: PRODUCT_ID,
  name: 'Lagos Pacer',
  slug: 'lagos-pacer',
  description: '',
  category: 'running',
  price: 8_500_000,
  images: [],
  variants: [{ size: 40, stock: 5 }],
  heldBySize: [],
  archived: false,
  archivedAt: null,
  revision: 0,
  createdAt: '2026-12-16T09:00:00.000Z',
  updatedAt: '2026-12-16T09:00:00.000Z',
};

const service = {
  listAdminProducts: jest.fn((_query: unknown) => Promise.resolve([])),
  getAdminProduct: jest.fn((_id: string) => Promise.resolve(PRODUCT)),
  createProduct: jest.fn((_input: unknown) => Promise.resolve(PRODUCT)),
  updateProduct: jest.fn((_id: string, _input: Record<string, unknown>) =>
    Promise.resolve(PRODUCT),
  ),
  archiveProduct: jest.fn((_id: string) => Promise.resolve({ ...PRODUCT, archived: true })),
  restoreProduct: jest.fn((_id: string) => Promise.resolve(PRODUCT)),
};

jest.unstable_mockModule('../services/admin-product-service.js', () => service);

// Load the code under test only after its dependencies are mocked.
const { adminRouter } = await import('./admin.js');
const { apiNotFound, errorHandler } = await import('../middleware/error-handler.js');

const CUSTOMER: PublicUser = {
  id: '64b7f0c2a1b2c3d4e5f60001',
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};
const ADMIN: PublicUser = { ...CUSTOMER, id: '64b7f0c2a1b2c3d4e5f60002', role: 'admin' };
const USERS: Record<string, PublicUser> = { 'customer-token': CUSTOMER, 'admin-token': ADMIN };

const VALID_CREATE = {
  name: 'Lagos Pacer',
  slug: 'lagos-pacer',
  category: 'running',
  price: 8_500_000,
  variants: [{ size: 40, stock: 5 }],
};
const VALID_UPDATE = {
  name: 'Lagos Pacer',
  category: 'running',
  price: 0,
  variants: [{ size: 40, stock: 5 }],
  revision: 0,
  expectedVariants: [{ size: 40, stock: 5 }],
};

interface RouteCase {
  name: string;
  method: 'GET' | 'POST' | 'PUT';
  path: string;
  body?: unknown;
  service: keyof typeof service;
  status: number;
}

/** Every admin route. A new route must be added here, so its protection is tested too. */
const ROUTES: RouteCase[] = [
  {
    name: 'list',
    method: 'GET',
    path: '/api/admin/products',
    service: 'listAdminProducts',
    status: 200,
  },
  {
    name: 'detail',
    method: 'GET',
    path: `/api/admin/products/${PRODUCT_ID}`,
    service: 'getAdminProduct',
    status: 200,
  },
  {
    name: 'create',
    method: 'POST',
    path: '/api/admin/products',
    body: VALID_CREATE,
    service: 'createProduct',
    status: 201,
  },
  {
    name: 'update',
    method: 'PUT',
    path: `/api/admin/products/${PRODUCT_ID}`,
    body: VALID_UPDATE,
    service: 'updateProduct',
    status: 200,
  },
  {
    name: 'archive',
    method: 'POST',
    path: `/api/admin/products/${PRODUCT_ID}/archive`,
    service: 'archiveProduct',
    status: 200,
  },
  {
    name: 'restore',
    method: 'POST',
    path: `/api/admin/products/${PRODUCT_ID}/restore`,
    service: 'restoreProduct',
    status: 200,
  },
];

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const api = express.Router();
  api.use('/admin', adminRouter);
  api.use(apiNotFound);
  app.use('/api', api);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

beforeEach(() => {
  verifyToken.mockReset();
  verifyToken.mockImplementation((token) => USERS[token]?.id ?? null);
  getUserById.mockReset();
  getUserById.mockImplementation((id) =>
    Promise.resolve(Object.values(USERS).find((user) => user.id === id) ?? null),
  );
  for (const mock of Object.values(service)) {
    mock.mockClear();
  }
});

interface JsonResponse {
  status: number;
  body: {
    success: boolean;
    data?: unknown;
    error?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

async function call(
  route: Pick<RouteCase, 'method' | 'path' | 'body'>,
  token?: string,
): Promise<JsonResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (route.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${route.path}`, {
    method: route.method,
    headers,
    ...(route.body !== undefined ? { body: JSON.stringify(route.body) } : {}),
  });
  return { status: response.status, body: (await response.json()) as JsonResponse['body'] };
}

function noServiceCalled(): void {
  for (const mock of Object.values(service)) {
    expect(mock).not.toHaveBeenCalled();
  }
}

describe('admin router authorization', () => {
  it.each(ROUTES)('$name: 401 without a token, and the service is never called', async (route) => {
    const response = await call(route);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ success: false, error: 'Please log in to continue' });
    noServiceCalled();
  });

  it.each(ROUTES)('$name: 401 with an invalid or expired token', async (route) => {
    const response = await call(route, 'forged-token');

    expect(response.status).toBe(401);
    noServiceCalled();
  });

  it.each(ROUTES)('$name: 403 for a customer, and the service is never called', async (route) => {
    const response = await call(route, 'customer-token');

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ success: false, error: 'You do not have access to this page' });
    noServiceCalled();
  });

  it.each(ROUTES)('$name: allowed for an admin', async (route) => {
    const response = await call(route, 'admin-token');

    expect(response.status).toBe(route.status);
    expect(response.body.success).toBe(true);
    expect(service[route.service]).toHaveBeenCalledTimes(1);
  });

  it('checks the role stored for the user, not the one a token holder claims', async () => {
    // The token is valid, but the database now says this user is a customer.
    getUserById.mockResolvedValue(CUSTOMER);

    const response = await call(ROUTES[0] as RouteCase, 'admin-token');

    expect(response.status).toBe(403);
  });

  it('protects unknown admin paths too: 403 for a customer before any 404', async () => {
    const response = await call(
      { method: 'GET', path: '/api/admin/secret-report' },
      'customer-token',
    );

    expect(response.status).toBe(403);
  });

  it('answers 404 for an unknown admin path once the admin is authorised', async () => {
    const response = await call({ method: 'GET', path: '/api/admin/secret-report' }, 'admin-token');

    expect(response.status).toBe(404);
  });

  it('never runs validation before authorization (no field errors leak to a customer)', async () => {
    const response = await call(
      { method: 'POST', path: '/api/admin/products', body: { price: -1 } },
      'customer-token',
    );

    expect(response.status).toBe(403);
    expect(response.body).not.toHaveProperty('fieldErrors');
  });
});

describe('admin router validation', () => {
  it('answers 400 with per-row field errors for an invalid product', async () => {
    const response = await call(
      {
        method: 'POST',
        path: '/api/admin/products',
        body: {
          ...VALID_CREATE,
          price: -1,
          variants: [
            { size: 40, stock: 1 },
            { size: 40, stock: -2 },
          ],
        },
      },
      'admin-token',
    );

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      success: false,
      error: 'Validation failed',
      fieldErrors: {
        price: ["Price can't be negative"],
        'variants.1.stock': ["Stock can't be negative"],
        'variants.1.size': ['EU 40 is listed more than once'],
      },
    });
    expect(service.createProduct).not.toHaveBeenCalled();
  });

  it('answers 400 on the row for a fractional stock (duplicates are checked once rows are whole numbers)', async () => {
    const response = await call(
      {
        method: 'POST',
        path: '/api/admin/products',
        body: { ...VALID_CREATE, variants: [{ size: 40, stock: 2.5 }] },
      },
      'admin-token',
    );

    expect(response.status).toBe(400);
    expect(response.body.fieldErrors).toEqual({
      'variants.0.stock': ['Stock must be a whole number'],
    });
  });

  it('accepts a price of zero', async () => {
    const response = await call(
      { method: 'POST', path: '/api/admin/products', body: { ...VALID_CREATE, price: 0 } },
      'admin-token',
    );

    expect(response.status).toBe(201);
  });

  it('strips a slug from an update before the service sees it', async () => {
    await call(
      {
        method: 'PUT',
        path: `/api/admin/products/${PRODUCT_ID}`,
        body: { ...VALID_UPDATE, slug: 'hijacked', reservations: [] },
      },
      'admin-token',
    );

    const [, body] = (service.updateProduct.mock.calls[0] ?? []) as unknown as [
      string,
      Record<string, unknown>,
    ];
    expect(body).not.toHaveProperty('slug');
    expect(body).not.toHaveProperty('reservations');
  });

  it('requires the loaded revision and stock on an update', async () => {
    const { revision: _revision, expectedVariants: _expected, ...withoutSnapshot } = VALID_UPDATE;

    const response = await call(
      { method: 'PUT', path: `/api/admin/products/${PRODUCT_ID}`, body: withoutSnapshot },
      'admin-token',
    );

    expect(response.status).toBe(400);
    expect(Object.keys(response.body.fieldErrors ?? {}).sort()).toEqual([
      'expectedVariants',
      'revision',
    ]);
  });

  it('answers 400 for an unknown status filter', async () => {
    const response = await call(
      { method: 'GET', path: '/api/admin/products?status=deleted' },
      'admin-token',
    );

    expect(response.status).toBe(400);
    expect(service.listAdminProducts).not.toHaveBeenCalled();
  });

  it('defaults the list to active products', async () => {
    await call({ method: 'GET', path: '/api/admin/products' }, 'admin-token');

    expect(service.listAdminProducts).toHaveBeenCalledWith({ status: 'active' });
  });
});
