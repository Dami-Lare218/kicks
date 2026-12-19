// Photo upload on the real test API (plan Phase 3). The suite forces empty
// Cloudinary keys (e2e/support/test-env.ts), so a valid photo stops at 503 and
// nothing ever reaches Cloudinary. Every check before that runs for real.
import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { signUpViaApi } from '../auth/auth-helpers.ts';
import { authHeader, deleteTempProduct, insertTempProduct } from '../cart/cart-helpers.ts';
import { adminGet, adminPut, editBody, signUpAdmin } from './admin-products-helpers.ts';

const UPLOAD_PATH = '/api/admin/product-images';
const MB = 1024 * 1024;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n');
const WRONG_TYPE = { image: ['Choose a JPEG, PNG or WebP photo'] };

async function upload(
  request: APIRequestContext,
  token: string | null,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<APIResponse> {
  return request.post(UPLOAD_PATH, {
    headers: token ? authHeader(token) : {},
    multipart: { image: file },
  });
}

function jpeg(buffer: Buffer = JPEG): { name: string; mimeType: string; buffer: Buffer } {
  return { name: 'ikoyi-low.jpg', mimeType: 'image/jpeg', buffer };
}

test.describe('Admin photo upload', () => {
  test('a visitor gets 401 and a customer gets 403', async ({ request }) => {
    expect((await upload(request, null, jpeg())).status()).toBe(401);

    const customer = await signUpViaApi(request);
    const refused = await upload(request, customer.token, jpeg());
    expect(refused.status()).toBe(403);
    expect(await refused.json()).toEqual({
      success: false,
      error: 'You do not have access to this page',
    });
  });

  test('a renamed PDF, a PDF and a 6 MB file are refused with an image field error', async ({
    request,
  }) => {
    const { token } = await signUpAdmin(request);

    const renamed = await upload(request, token, jpeg(PDF));
    expect(renamed.status()).toBe(400);
    expect(((await renamed.json()) as { fieldErrors: unknown }).fieldErrors).toEqual(WRONG_TYPE);

    const pdf = await upload(request, token, {
      name: 'lookbook.pdf',
      mimeType: 'application/pdf',
      buffer: PDF,
    });
    expect(pdf.status()).toBe(400);
    expect(((await pdf.json()) as { fieldErrors: unknown }).fieldErrors).toEqual(WRONG_TYPE);

    const large = Buffer.alloc(6 * MB);
    JPEG.copy(large);
    const tooLarge = await upload(request, token, jpeg(large));
    expect(tooLarge.status()).toBe(400);
    expect(((await tooLarge.json()) as { fieldErrors: unknown }).fieldErrors).toEqual({
      image: ['Photos must be 5 MB or smaller'],
    });
  });

  test('a valid photo stops at 503 in the test environment, so Cloudinary is never called', async ({
    request,
  }) => {
    const { token } = await signUpAdmin(request);

    const response = await upload(request, token, jpeg());

    expect(response.status()).toBe(503);
    expect(await response.json()).toEqual({
      success: false,
      error: 'Image upload is not configured',
    });
  });

  test('a product accepts a photo URL in the store’s Cloudinary folder and refuses any other', async ({
    request,
  }) => {
    const shoe = await insertTempProduct([{ size: 40, stock: 2 }]);
    try {
      const { token } = await signUpAdmin(request);
      const loaded = await adminGet(request, token, shoe.id);
      const own =
        'https://res.cloudinary.com/kicks-e2e/image/upload/v1734000000/kicks/products/q1w2e3.jpg';

      const foreign = await adminPut(
        request,
        token,
        shoe.id,
        editBody(loaded, loaded.variants, {
          imageUrl: 'https://res.cloudinary.com/someone-else/image/upload/kicks/products/x.jpg',
        }),
      );
      expect(foreign.status()).toBe(400);
      expect(((await foreign.json()) as { fieldErrors: unknown }).fieldErrors).toEqual({
        imageUrl: ['Choose a photo uploaded to Kicks'],
      });

      const saved = await adminPut(
        request,
        token,
        shoe.id,
        editBody(loaded, loaded.variants, { imageUrl: own }),
      );
      expect(saved.status()).toBe(200);
      expect((await adminGet(request, token, shoe.id)).imageUrl).toBe(own);
    } finally {
      await deleteTempProduct(shoe);
    }
  });
});
