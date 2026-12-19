// Archived products on the real API (plan Phase 2): hidden from the catalogue,
// the product page and carts, refused at checkout, and restorable. Orders keep
// their own copy of the product, so past orders never change.
import { expect, test, type APIRequestContext } from '@playwright/test';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import {
  deleteTempProduct,
  getCartViaApi,
  insertTempProduct,
  postCartItem,
  type TempProduct,
} from '../cart/cart-helpers.ts';
import {
  customerWithCart,
  lineOf,
  orderViaApi,
  placeOrder,
  postOrder,
} from '../checkout/checkout-helpers.ts';
import { adminArchive, adminGet, adminRestore, signUpAdmin } from './admin-products-helpers.ts';

const CART_HAS_ISSUES =
  "Some items in your cart can't be bought as they are. Update your cart and try again.";

async function catalogueSlugs(request: APIRequestContext, query = ''): Promise<string[]> {
  const response = await request.get(`/api/products${query}`);
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: { products: { slug: string }[] } };
  return body.data.products.map((product) => product.slug);
}

async function productPageStatus(
  request: APIRequestContext,
  product: TempProduct,
): Promise<number> {
  return (await request.get(`/api/products/${product.slug}`)).status();
}

test.describe('Archived products', () => {
  test('disappear from the catalogue, the product page, carts and checkout, and come back on restore', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const { token: adminToken } = await signUpAdmin(request);
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      expect(await catalogueSlugs(request)).toContain(shoe.slug);

      const archived = await adminArchive(request, adminToken, shoe.id);
      expect(archived.status()).toBe(200);
      // Archiving twice is harmless.
      expect((await adminArchive(request, adminToken, shoe.id)).status()).toBe(200);

      expect(await catalogueSlugs(request)).not.toContain(shoe.slug);
      expect(await catalogueSlugs(request, '?category=training')).not.toContain(shoe.slug);
      expect(await productPageStatus(request, shoe)).toBe(404);

      // The cart keeps the line but marks it unavailable, without a price.
      const cart = await getCartViaApi(request, customer.token);
      expect(lineOf(cart, shoe, 40)).toMatchObject({
        status: 'unavailable',
        product: null,
        unitPrice: null,
      });
      expect(cart.hasIssues).toBe(true);

      // Nobody can add it, and checkout is refused before any stock moves.
      const stranger = await signUpViaApi(request);
      const added = await postCartItem(request, stranger.token, {
        productId: shoe.id,
        size: 40,
        quantity: 1,
      });
      expect(added.status()).toBe(404);
      const refused = await postOrder(request, customer.token, 'cod');
      expect(refused.status()).toBe(409);
      expect(((await refused.json()) as { error: string }).error).toBe(CART_HAS_ISSUES);
      expect((await adminGet(request, adminToken, shoe.id)).variants).toEqual([
        { size: 40, stock: 4 },
      ]);

      // Admins still see it, and restoring makes it buyable again.
      const list = await request.get('/api/admin/products?status=archived', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const archivedSlugs = (
        (await list.json()) as { data: { products: { slug: string }[] } }
      ).data.products.map((product) => product.slug);
      expect(archivedSlugs).toContain(shoe.slug);

      expect((await adminRestore(request, adminToken, shoe.id)).status()).toBe(200);
      expect(await catalogueSlugs(request)).toContain(shoe.slug);
      expect(await productPageStatus(request, shoe)).toBe(200);
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 40)?.status).toBe(
        'available',
      );
      const { order } = await placeOrder(request, customer.token, 'cod');
      expect(order.status).not.toBe('cancelled');
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('past orders keep their name, price and photo after the product is edited and archived', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 4 }]);
    try {
      const { token: adminToken } = await signUpAdmin(request);
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 2 }]);
      const { order } = await placeOrder(request, customer.token, 'cod');
      const before = await orderViaApi(request, customer.token, order.id);

      const loaded = await adminGet(request, adminToken, shoe.id);
      const edited = await request.put(`/api/admin/products/${shoe.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
        data: {
          name: 'Renamed After Sale',
          description: loaded.description,
          category: 'running',
          price: shoe.price * 2,
          imageUrl: '/images/products/stride-runner-2.jpg',
          images: [],
          variants: [{ size: 40, stock: 9 }],
          revision: loaded.revision,
          expectedVariants: loaded.variants,
        },
      });
      expect(edited.status()).toBe(200);
      expect((await adminArchive(request, adminToken, shoe.id)).status()).toBe(200);

      const after = await orderViaApi(request, customer.token, order.id);
      expect(after).toEqual(before);
      expect(after.items[0]).toMatchObject({ size: 40, quantity: 2, lineTotal: shoe.price * 2 });
      expect(after.total).toBe(before.total);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});
