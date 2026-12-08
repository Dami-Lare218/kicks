import { expect, test } from '@playwright/test';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { failureOf, getCartViaApi, postCartItem, productIdFor } from './cart-helpers.ts';

test.describe('QA-5: Invalid cart payloads return 400 with fieldErrors, an unknown product returns 404 and a size the shoe is not made in returns 400', () => {
  test('malformed productId, size 0, quantity 11 and a missing size are 400; unknown product 404; EU 50 400', async ({
    request,
  }) => {
    const { token } = await signUpViaApi(request);
    const productId = await productIdFor(request, 'ikoyi-low');

    const cases: { data: Record<string, unknown>; field: string }[] = [
      { data: { productId: 'not-an-id', size: 40 }, field: 'productId' },
      { data: { productId, size: 0 }, field: 'size' },
      { data: { productId, size: 40, quantity: 11 }, field: 'quantity' },
      { data: { productId }, field: 'size' },
    ];
    for (const { data, field } of cases) {
      const response = await postCartItem(request, token, data);
      expect(response.status(), JSON.stringify(data)).toBe(400);
      const body = await failureOf(response);
      expect(body.success).toBe(false);
      expect(body.error).toBe('Validation failed');
      expect(body.fieldErrors?.[field]?.length ?? 0, field).toBeGreaterThan(0);
    }

    const unknown = await postCartItem(request, token, {
      productId: '64b7f0c2a1b2c3d4e5f6ffff',
      size: 40,
    });
    expect(unknown.status()).toBe(404);
    expect(await failureOf(unknown)).toEqual({ success: false, error: 'Product not found' });

    const wrongSize = await postCartItem(request, token, { productId, size: 50 });
    expect(wrongSize.status()).toBe(400);
    expect((await failureOf(wrongSize)).fieldErrors).toEqual({
      size: ['This shoe is not made in that size'],
    });

    // Nothing invalid was saved.
    expect((await getCartViaApi(request, token)).items).toEqual([]);
  });
});
