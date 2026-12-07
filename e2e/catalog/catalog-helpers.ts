import { expect, type Locator, type Page } from '@playwright/test';

import { PRODUCT_FIXTURES } from '../support/seed-products.ts';

/** The fixtures loaded into kicks-test by the Playwright globalSetup, newest first. */
export const FIXTURES_NEWEST_FIRST = [...PRODUCT_FIXTURES].reverse();

export type ProductFixture = (typeof PRODUCT_FIXTURES)[number];

export function fixturesInCategory(category: string): ProductFixture[] {
  return FIXTURES_NEWEST_FIRST.filter((fixture) => fixture.category === category);
}

/** True for the catalogue API request (`/api/products` with any query), not the `/products` page. */
export function isProductsApi(url: URL): boolean {
  return url.pathname === '/api/products';
}

/** Product cards in the catalogue grid: each is a link to `/products/<slug>`. */
export function productCards(page: Page): Locator {
  return page.getByRole('main').locator('a[href^="/products/"]');
}

export function productCard(page: Page, name: string): Locator {
  return productCards(page).filter({ has: page.getByRole('heading', { name, exact: true }) });
}

export function categoryNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Filter by category' });
}

export function categoryLink(page: Page, label: string): Locator {
  return categoryNav(page).getByRole('link', { name: label, exact: true });
}

export function sortSelect(page: Page): Locator {
  return page.getByLabel('Sort by');
}

/** The names on the visible cards, in grid order. */
export async function cardNames(page: Page): Promise<string[]> {
  return productCards(page).getByRole('heading').allInnerTexts();
}

/** The ₦ prices on the visible cards, in grid order, converted back to kobo. */
export async function cardPricesInKobo(page: Page): Promise<number[]> {
  const texts = await productCards(page).locator('p').allInnerTexts();
  return texts.map((text) => {
    expect(text).toContain('₦');
    return Number(text.replace(/[^\d]/g, '')) * 100;
  });
}

/** Waits until the grid shows exactly the given product names, in that order. */
export async function expectCardNames(page: Page, names: string[]): Promise<void> {
  await expect(productCards(page).getByRole('heading')).toHaveText(names);
}

/** Presses Tab until `target` has focus, failing if it is never reached. */
export async function tabTo(page: Page, target: Locator, maxPresses = 60): Promise<void> {
  for (let press = 0; press < maxPresses; press += 1) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) {
      return;
    }
  }
  throw new Error(`Tab never reached the target after ${maxPresses} presses`);
}

/** The Kicks focus ring (docs/ui.md `focus-ring`): a visible solid outline on keyboard focus. */
export async function expectVisibleFocusRing(target: Locator): Promise<void> {
  await expect(target).toBeFocused();
  await expect(target).toHaveCSS('outline-style', 'solid');
  await expect(target).toHaveCSS('outline-width', '3px');
}
