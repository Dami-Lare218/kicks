// Browser helpers for the admin UI specs (plans/feat/admin-products.md, Phases 4–7).
// Photo uploads are intercepted with page.route, so Cloudinary is never called:
// the E2E API is always "not configured" for uploads (FORCED_UPLOAD_VARS).
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { openWithToken } from '../auth/auth-helpers.ts';
import { FORCED_UPLOAD_VARS } from '../support/test-env.ts';
import { signUpAdmin } from './admin-products-helpers.ts';

/** A real JPEG from the client's public photos, used as an upload and as the "hosted" photo. */
export const JPEG_BYTES = readFileSync('client/public/images/products/ikoyi-low.jpg');

/** A product photo URL in the test store's Cloudinary cloud and folder (never fetched). */
export function fakeCloudinaryUrl(): string {
  const cloud = FORCED_UPLOAD_VARS.CLOUDINARY_CLOUD_NAME;
  const folder = FORCED_UPLOAD_VARS.CLOUDINARY_FOLDER;
  return `https://res.cloudinary.com/${cloud}/image/upload/v1734000000/${folder}/qa-${randomUUID()}.jpg`;
}

/**
 * Answers the upload route as a configured server would, and serves Cloudinary
 * photo URLs from a local JPEG, so the test never reaches Cloudinary.
 * Returns the uploaded URLs in order.
 */
export async function interceptPhotoUploads(page: Page): Promise<string[]> {
  const uploaded: string[] = [];
  await page.route('**/api/admin/product-images', async (route) => {
    const url = fakeCloudinaryUrl();
    uploaded.push(url);
    await route.fulfill({
      status: 201,
      json: {
        success: true,
        data: {
          url,
          publicId: url.replace(/^.*\/upload\/v\d+\//, '').replace(/\.jpg$/, ''),
          format: 'jpg',
          width: 900,
          height: 900,
          bytes: JPEG_BYTES.length,
        },
      },
    });
  });
  await page.route('https://res.cloudinary.com/**', async (route) => {
    await route.fulfill({ contentType: 'image/jpeg', body: JPEG_BYTES });
  });
  return uploaded;
}

/** A new admin, signed in to the browser. */
export async function openAsAdmin(page: Page, request: APIRequestContext): Promise<string> {
  const { token } = await signUpAdmin(request);
  await openWithToken(page, token);
  return token;
}

export function photoInput(page: Page): Locator {
  return page.locator('input[type="file"]');
}

export function sizeInputs(page: Page): Locator {
  return page.getByRole('textbox', { name: /^EU size/ });
}

export function stockInputs(page: Page): Locator {
  return page.getByRole('textbox', { name: /^Pairs in stock/ });
}

/** Adds an empty size row and fills it. */
export async function addSizeRow(page: Page, size: string, stock: string): Promise<void> {
  const before = await sizeInputs(page).count();
  await page.getByRole('button', { name: 'Add size' }).click();
  await expect(sizeInputs(page)).toHaveCount(before + 1);
  await sizeInputs(page).nth(before).fill(size);
  await stockInputs(page).nth(before).fill(stock);
}

/** The admin table row (from `lg`) for a product name. */
export function tableRow(page: Page, name: string): Locator {
  return page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
}
