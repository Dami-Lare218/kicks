import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { addViaApi, authHeader, type TempProduct } from '../cart/cart-helpers.ts';
import {
  mockTransaction,
  placeOrder,
  verifyPayment,
  type ApiOrder,
  type PaymentMethod,
} from '../checkout/checkout-helpers.ts';

/** One row of `GET /api/orders` (docs/api.md, `OrderSummary`). */
export interface ApiOrderSummary {
  id: string;
  number: string;
  placedAt: string;
  total: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus: string;
  status: string;
  itemCount: number;
}

export const ORDER_SUMMARY_KEYS = [
  'currency',
  'id',
  'itemCount',
  'number',
  'paymentMethod',
  'paymentStatus',
  'placedAt',
  'status',
  'total',
];

export interface Customer {
  token: string;
  userId: string;
  email: string;
}

/** A new customer with no orders. */
export async function newCustomer(request: APIRequestContext): Promise<Customer> {
  const { token, user, email } = await signUpViaApi(request);
  return { token, userId: user.id, email };
}

/** Adds the pairs to the customer's cart and places a COD or Flutterwave order (201). */
export async function orderPairs(
  request: APIRequestContext,
  customer: Customer,
  product: TempProduct,
  size: number,
  quantity: number,
  paymentMethod: PaymentMethod,
): Promise<ApiOrder> {
  await addViaApi(request, customer.token, product.id, size, quantity);
  return (await placeOrder(request, customer.token, paymentMethod)).order;
}

/** Pays a Flutterwave order through the mock and the verify endpoint, and expects it paid. */
export async function payOnline(
  request: APIRequestContext,
  customer: Customer,
  order: ApiOrder,
): Promise<void> {
  const transaction = await mockTransaction({
    txRef: order.paymentReference ?? '',
    status: 'successful',
  });
  const response = await verifyPayment(request, customer.token, order.id, {
    transactionId: String(transaction.id),
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { data: { order: ApiOrder } };
  expect(body.data.order.paymentStatus).toBe('paid');
}

export async function listOrdersViaApi(
  request: APIRequestContext,
  token: string | null,
): Promise<{ status: number; orders: ApiOrderSummary[] }> {
  const response = await request.get('/api/orders', {
    headers: token ? authHeader(token) : {},
  });
  const body = (await response.json()) as { data?: { orders: ApiOrderSummary[] } };
  return { status: response.status(), orders: body.data?.orders ?? [] };
}

/** The rows of the orders list. */
export function orderRows(page: Page): Locator {
  return page.getByRole('list', { name: 'Orders' }).getByRole('listitem');
}

/** An order's date as the page shows it, formatted in the browser's own time zone. */
export async function shownDate(page: Page, isoDate: string): Promise<string> {
  return page.evaluate(
    (iso) =>
      new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'long', year: 'numeric' }).format(
        new Date(iso),
      ),
    isoDate,
  );
}
