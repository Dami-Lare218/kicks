import { expect, test } from '@playwright/test';

import { expiredTokenFor, signUpViaApi, tamperedToken } from '../auth/auth-helpers.ts';
import { authHeader, deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { qaSlug, setUserRole, signUpAdmin } from './admin-products-helpers.ts';

interface AdminRoute {
  name: string;
  method: 'get' | 'post' | 'put';
  path: (productId: string) => string;
  body?: Record<string, unknown>;
}

const SLUG = qaSlug();

/** Every admin route, with a valid body so only authorization can refuse it. */
const ROUTES: AdminRoute[] = [
  { name: 'list', method: 'get', path: () => '/api/admin/products' },
  { name: 'detail', method: 'get', path: (id) => `/api/admin/products/${id}` },
  {
    name: 'create',
    method: 'post',
    path: () => '/api/admin/products',
    body: {
      name: 'QA Admin Shoe',
      slug: SLUG,
      category: 'running',
      price: 100,
      variants: [{ size: 40, stock: 1 }],
    },
  },
  {
    name: 'update',
    method: 'put',
    path: (id) => `/api/admin/products/${id}`,
    body: {
      name: 'Hijacked',
      category: 'running',
      price: 1,
      variants: [{ size: 40, stock: 999 }],
      revision: 0,
      expectedVariants: [{ size: 40, stock: 3 }],
    },
  },
  { name: 'archive', method: 'post', path: (id) => `/api/admin/products/${id}/archive` },
  { name: 'restore', method: 'post', path: (id) => `/api/admin/products/${id}/restore` },
];

test.describe('Admin API authorization', () => {
  test('every admin route answers 401 without a token, 401 for a bad token, and 403 for a customer, changing nothing', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const customer = await signUpViaApi(request);
      const credentials: { label: string; headers: Record<string, string>; status: number }[] = [
        { label: 'no token', headers: {}, status: 401 },
        {
          label: 'tampered token',
          headers: authHeader(tamperedToken(customer.token)),
          status: 401,
        },
        {
          label: 'expired token',
          headers: authHeader(expiredTokenFor(customer.user.id)),
          status: 401,
        },
        { label: 'customer', headers: authHeader(customer.token), status: 403 },
      ];

      for (const route of ROUTES) {
        for (const credential of credentials) {
          const response = await request[route.method](route.path(shoe.id), {
            headers: credential.headers,
            ...(route.body ? { data: route.body } : {}),
          });
          expect(response.status(), `${route.name} with ${credential.label}`).toBe(
            credential.status,
          );
          const body = (await response.json()) as { success: boolean; fieldErrors?: unknown };
          expect(body.success).toBe(false);
          expect(body).not.toHaveProperty('fieldErrors');
        }
      }

      // Nothing was created, edited or archived.
      expect((await request.get(`/api/products/${SLUG}`)).status()).toBe(404);
      const stored = await request.get(`/api/products/${shoe.slug}`);
      expect(stored.status()).toBe(200);
      expect(
        ((await stored.json()) as { data: { product: { name: string } } }).data.product.name,
      ).toBe(shoe.name);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('an admin reaches every admin route', async ({ request }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    const { token } = await signUpAdmin(request);
    try {
      expect(
        (await request.get('/api/admin/products', { headers: authHeader(token) })).status(),
      ).toBe(200);
      const detail = await request.get(`/api/admin/products/${shoe.id}`, {
        headers: authHeader(token),
      });
      expect(detail.status()).toBe(200);
      expect(
        (
          await request.post(`/api/admin/products/${shoe.id}/archive`, {
            headers: authHeader(token),
          })
        ).status(),
      ).toBe(200);
      expect(
        (
          await request.post(`/api/admin/products/${shoe.id}/restore`, {
            headers: authHeader(token),
          })
        ).status(),
      ).toBe(200);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('a demoted admin loses access on the next request', async ({ request }) => {
    const { token, userId } = await signUpAdmin(request);
    expect(
      (await request.get('/api/admin/products', { headers: authHeader(token) })).status(),
    ).toBe(200);

    // The role is read from the database on every request, never from the token.
    await setUserRole(userId, 'customer');

    expect(
      (await request.get('/api/admin/products', { headers: authHeader(token) })).status(),
    ).toBe(403);
  });
});
