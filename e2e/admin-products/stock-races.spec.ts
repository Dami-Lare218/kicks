// Admin edits against checkout on the real kicks-test database (plan Phase 2,
// races R1–R4). An admin save is one compare-and-set: it writes only when the
// revision and every size's stock still match what the admin loaded, so a
// reservation, release or archive in between makes it write nothing (409).
import { expect, test, type APIRequestContext } from '@playwright/test';

import { deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import {
  customerWithCart,
  mockTransaction,
  placeOrder,
  postOrder,
  sendWebhook,
  waitForOrder,
} from '../checkout/checkout-helpers.ts';
import {
  accountedPairs,
  adminArchive,
  adminGet,
  adminPut,
  editBody,
  signUpAdmin,
  stockAndHolds,
} from './admin-products-helpers.ts';

const STOCK_CHANGED_40 =
  'Stock for EU 40 changed because of a checkout. Reload to see the latest stock.';
const HELD_41 = "EU 41 is held by a checkout in progress, so it can't be removed yet.";

async function errorOf(response: { json: () => Promise<unknown> }): Promise<{
  error: string;
  fieldErrors?: Record<string, string[]>;
}> {
  return (await response.json()) as { error: string; fieldErrors?: Record<string, string[]> };
}

/** Makes Flutterwave report this payment's outcome and delivers the signed webhook. */
async function settle(
  request: APIRequestContext,
  txRef: string | null,
  status: 'successful' | 'failed',
): Promise<void> {
  const transaction = await mockTransaction({ txRef: txRef ?? '', status });
  expect((await sendWebhook(request, transaction.id)).status()).toBe(200);
}

test.describe('Admin edits against checkout stock', () => {
  test('R1: a reservation after the admin loaded makes the save write nothing; a reload then saves on top of the hold', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const { token } = await signUpAdmin(request);
      const loaded = await adminGet(request, token, shoe.id);
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');

      const stale = await adminPut(
        request,
        token,
        shoe.id,
        editBody(loaded, [{ size: 40, stock: 10 }]),
      );
      expect(stale.status()).toBe(409);
      expect((await errorOf(stale)).error).toBe(STOCK_CHANGED_40);
      let state = await stockAndHolds(shoe);
      expect(state.variants).toEqual([{ size: 40, stock: 2 }]);
      expect(state.holds).toEqual([{ order: order.id, size: 40, quantity: 1 }]);

      // Reloaded, the admin sees the hold and sets the available count.
      const reloaded = await adminGet(request, token, shoe.id);
      expect(reloaded.heldBySize).toEqual([{ size: 40, held: 1 }]);
      const saved = await adminPut(
        request,
        token,
        shoe.id,
        editBody(reloaded, [{ size: 40, stock: 10 }]),
      );
      expect(saved.status()).toBe(200);
      state = await stockAndHolds(shoe);
      expect(state.variants).toEqual([{ size: 40, stock: 10 }]);
      expect(state.holds).toEqual([{ order: order.id, size: 40, quantity: 1 }]);

      // A failed payment then returns its pair on top of the new count.
      await settle(request, order.paymentReference, 'failed');
      await waitForOrder(order.id, { status: 'cancelled', stockState: 'released' });
      state = await stockAndHolds(shoe);
      expect(state.variants).toEqual([{ size: 40, stock: 11 }]);
      expect(state.holds).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('R2: a release after the admin loaded makes the save write nothing', async ({ request }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const { token } = await signUpAdmin(request);
      const customer = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 2 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      const loaded = await adminGet(request, token, shoe.id);
      expect(loaded.variants).toEqual([{ size: 40, stock: 1 }]);

      await settle(request, order.paymentReference, 'failed');
      await waitForOrder(order.id, { status: 'cancelled', stockState: 'released' });

      const stale = await adminPut(
        request,
        token,
        shoe.id,
        editBody(loaded, [{ size: 40, stock: 0 }]),
      );
      expect(stale.status()).toBe(409);
      // The released pairs were not wiped out by the stale count.
      const state = await stockAndHolds(shoe);
      expect(state.variants).toEqual([{ size: 40, stock: 3 }]);
      expect(state.holds).toEqual([]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('R3: a held size cannot be removed; after the payment commits, the same edit succeeds without a reload', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([
      { size: 40, stock: 3 },
      { size: 41, stock: 2 },
    ]);
    try {
      const { token } = await signUpAdmin(request);
      const customer = await customerWithCart(request, [{ product: shoe, size: 41, quantity: 1 }]);
      const { order } = await placeOrder(request, customer.token, 'flutterwave');
      const loaded = await adminGet(request, token, shoe.id);
      const removal = editBody(loaded, [{ size: 40, stock: 3 }]);

      const refused = await adminPut(request, token, shoe.id, removal);
      expect(refused.status()).toBe(409);
      expect(await errorOf(refused)).toMatchObject({
        error: HELD_41,
        fieldErrors: { variants: [HELD_41] },
      });
      expect((await stockAndHolds(shoe)).holds).toHaveLength(1);

      // Committing removes the hold record but never touches stock or the revision.
      await settle(request, order.paymentReference, 'successful');
      await waitForOrder(order.id, { paymentStatus: 'paid', stockState: 'committed' });
      expect(await stockAndHolds(shoe)).toMatchObject({
        variants: [
          { size: 40, stock: 3 },
          { size: 41, stock: 1 },
        ],
        holds: [],
      });

      const saved = await adminPut(request, token, shoe.id, removal);
      expect(saved.status()).toBe(200);
      expect((await stockAndHolds(shoe)).variants).toEqual([{ size: 40, stock: 3 }]);
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('R4: archiving during a payment lets that payment finish, and refuses new checkouts', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 3 }]);
    try {
      const { token } = await signUpAdmin(request);
      const paying = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const waiting = await customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]);
      const { order } = await placeOrder(request, paying.token, 'flutterwave');

      expect((await adminArchive(request, token, shoe.id)).status()).toBe(200);

      // The second customer's checkout is refused before any stock moves.
      const refused = await postOrder(request, waiting.token, 'cod');
      expect(refused.status()).toBe(409);
      expect((await stockAndHolds(shoe)).variants).toEqual([{ size: 40, stock: 2 }]);

      // The payment already in progress still commits.
      await settle(request, order.paymentReference, 'successful');
      await waitForOrder(order.id, { paymentStatus: 'paid', stockState: 'committed' });
      expect(await stockAndHolds(shoe)).toMatchObject({
        variants: [{ size: 40, stock: 2 }],
        holds: [],
      });
    } finally {
      await deleteTempProduct(shoe);
    }
  });

  test('simultaneous checkouts and an admin save never lose, invent or overwrite pairs', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 5 }]);
    try {
      const { token } = await signUpAdmin(request);
      const customers = await Promise.all(
        [1, 2, 3, 4].map(() =>
          customerWithCart(request, [{ product: shoe, size: 40, quantity: 1 }]),
        ),
      );
      const loaded = await adminGet(request, token, shoe.id);

      const [save, ...orders] = await Promise.all([
        adminPut(request, token, shoe.id, editBody(loaded, [{ size: 40, stock: 20 }])),
        ...customers.map((customer) => postOrder(request, customer.token, 'cod')),
      ]);
      const placed = orders.filter((response) => response.status() === 201).length;
      expect(orders.every((response) => [201, 409].includes(response.status()))).toBe(true);
      expect([200, 409]).toContain(save.status());

      const state = await stockAndHolds(shoe);
      const stock = accountedPairs(state, 40);
      expect(state.holds).toEqual([]);
      expect(stock).toBeGreaterThanOrEqual(0);
      if (save.status() === 409) {
        // Nothing was overwritten: every placed order took exactly one pair of the original 5.
        expect(stock).toBe(5 - placed);
        expect(state.revision ?? 0).toBe(0);
      } else {
        // The save landed before every placed order touched the stock, so those
        // orders took from the new count; no order's pair was overwritten.
        expect(stock).toBe(20 - placed);
        expect(state.revision).toBe(1);
      }
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});
