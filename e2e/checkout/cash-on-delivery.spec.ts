import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import {
  authHeader,
  deleteTempProduct,
  failureOf,
  getCartViaApi,
  insertTempProduct,
} from '../cart/cart-helpers.ts';
import {
  ADDRESS,
  choosePayment,
  countOrdersFor,
  customerWithCart,
  fillAddress,
  holdsOn,
  lineOf,
  orderIdFromUrl,
  postOrder,
  stockOf,
  waitForOrder,
  type ApiOrder,
} from './checkout-helpers.ts';

interface PlaceOrderBody {
  data: { order: ApiOrder; payment?: unknown };
}

test.describe('QA-2: COD', () => {
  test('a COD order is placed with 201, confirmed as pay on delivery, and takes its lines and stock', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 41, stock: 3 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 41, quantity: 2 }]);
      await openWithToken(page, customer.token);
      await page.goto('/checkout');
      await fillAddress(page);
      await choosePayment(page, 'cod');

      const placed = page.waitForResponse(
        (response) =>
          response.url().endsWith('/api/orders') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: 'Place order' }).click();
      expect((await placed).status()).toBe(201);

      await page.waitForURL(/\/checkout\/confirmation\/[a-f\d]{24}/);
      const orderId = orderIdFromUrl(page.url());
      await expect(page.getByRole('heading', { name: 'Order placed' })).toBeVisible();
      await expect(page.getByText('Pay in cash when it arrives.')).toBeVisible();

      await waitForOrder(orderId, {
        paymentStatus: 'pending',
        status: 'pending',
        stockState: 'committed',
        cartState: 'reconciled',
      });
      expect(lineOf(await getCartViaApi(request, customer.token), shoe, 41)).toBeUndefined();
      expect(await stockOf(shoe, 41)).toBe(1);
      expect(await holdsOn(shoe)).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('submitting the same checkoutKey again returns the same order, not a second one', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 41, stock: 3 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 41, quantity: 1 }]);
      const checkoutKey = randomUUID();

      const first = await postOrder(request, customer.token, 'cod', checkoutKey);
      expect(first.status()).toBe(201);
      const again = await postOrder(request, customer.token, 'cod', checkoutKey);
      expect(again.status()).toBe(200);

      const firstOrder = ((await first.json()) as PlaceOrderBody).data.order;
      const againOrder = ((await again.json()) as PlaceOrderBody).data.order;
      expect(againOrder.id).toBe(firstOrder.id);
      expect(await countOrdersFor(customer.userId)).toBe(1);
      expect(await stockOf(shoe, 41)).toBe(2);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('empty required fields or a bad phone are refused with 400 and shown inline', async ({
    page,
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 41, stock: 3 }]);
    try {
      const customer = await customerWithCart(request, [{ product: shoe, size: 41, quantity: 1 }]);

      const refused = await request.post('/api/orders', {
        headers: authHeader(customer.token),
        data: {
          checkoutKey: randomUUID(),
          shippingAddress: { ...ADDRESS, fullName: '', phone: '12345' },
          paymentMethod: 'cod',
        },
      });
      expect(refused.status()).toBe(400);
      expect(Object.keys((await failureOf(refused)).fieldErrors ?? {}).length).toBeGreaterThan(0);

      await openWithToken(page, customer.token);
      await page.goto('/checkout');
      await choosePayment(page, 'cod');
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(page.getByText('Enter the full name for delivery')).toBeVisible();
      await expect(page.getByText('Enter the street address')).toBeVisible();
      await expect(page.getByText('Enter the city or town')).toBeVisible();
      await expect(page.getByLabel('Full name', { exact: true })).toHaveAttribute(
        'aria-invalid',
        'true',
      );

      await fillAddress(page);
      await page.getByLabel('Phone number', { exact: true }).fill('12345');
      await page.getByRole('button', { name: 'Place order' }).click();
      await expect(
        page.getByText('Enter a Nigerian mobile number, for example 0803 123 4567'),
      ).toBeVisible();

      expect(await countOrdersFor(customer.userId)).toBe(0);
      expect(await stockOf(shoe, 41)).toBe(3);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});
