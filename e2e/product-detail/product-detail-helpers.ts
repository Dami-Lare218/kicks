import { expect, type Locator, type Page } from '@playwright/test';

import { PRODUCT_FIXTURES } from '../support/seed-products.ts';

export type ProductFixture = (typeof PRODUCT_FIXTURES)[number];

/** A catalogue fixture loaded into kicks-test by the Playwright globalSetup. */
export function fixture(slug: string): ProductFixture {
  const found = PRODUCT_FIXTURES.find((product) => product.slug === slug);
  if (!found) {
    throw new Error(`No product fixture with slug ${slug}`);
  }
  return found;
}

/** True for the product detail API request (`/api/products/<slug>`), not the page. */
export function isProductDetailApi(url: URL): boolean {
  return /^\/api\/products\/[^/]+$/.test(url.pathname);
}

/** The radio for an EU size. Its accessible name is "EU 40", "EU 42, sold out" and so on. */
export function sizeRadio(page: Page, size: number): Locator {
  return page.getByRole('radio', { name: new RegExp(`^EU ${size}(,|$)`) });
}

/** The visible tile (label) that wraps a size radio. */
export function sizeTile(page: Page, size: number): Locator {
  return page.locator('label').filter({ has: sizeRadio(page, size) });
}

export function sizeGroup(page: Page): Locator {
  return page.getByRole('group', { name: 'Select EU size' });
}

export function addToCartButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Add to cart' });
}

/** Waits for the product heading, so the product has loaded. */
export async function expectProductLoaded(page: Page, name: string): Promise<void> {
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** Picks a size by clicking its tile, as a shopper would. */
export async function pickSize(page: Page, size: number): Promise<void> {
  await sizeTile(page, size).click();
  await expect(sizeRadio(page, size)).toBeChecked();
}

/** Asserts that no size radio is selected. */
export async function expectNoSizeSelected(page: Page): Promise<void> {
  const radios = sizeGroup(page).getByRole('radio');
  await expect(radios).not.toHaveCount(0);
  for (const radio of await radios.all()) {
    await expect(radio).not.toBeChecked();
  }
}
