import { expect, test } from '@playwright/test';

import {
  categoryLink,
  cardNames,
  expectCardNames,
  fixturesInCategory,
  FIXTURES_NEWEST_FIRST,
  productCards,
} from './catalog-helpers.ts';

const RUNNING_NAMES = fixturesInCategory('running').map((fixture) => fixture.name);

test.describe('QA-2: The visitor picks Running, uses the landing Running tile, then picks All', () => {
  test('picking Running filters the grid, updates the URL and marks Running as current', async ({
    page,
  }) => {
    await page.goto('/products');
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);

    await categoryLink(page, 'Running').click();

    await expect(page).toHaveURL('/products?category=running');
    await expect(page.getByRole('heading', { level: 1, name: 'Running' })).toBeVisible();
    await expectCardNames(page, RUNNING_NAMES);
    await expect(categoryLink(page, 'Running')).toHaveAttribute('aria-current', 'page');
    await expect(categoryLink(page, 'All')).not.toHaveAttribute('aria-current', 'page');

    await categoryLink(page, 'All').click();

    await expect(page).toHaveURL('/products');
    await expect(page.getByRole('heading', { level: 1, name: 'All shoes' })).toBeVisible();
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);
    await expect(categoryLink(page, 'All')).toHaveAttribute('aria-current', 'page');
    await expect(categoryLink(page, 'Running')).not.toHaveAttribute('aria-current', 'page');
  });

  test('the landing page Running tile opens the same Running view', async ({ page }) => {
    await page.goto('/');

    const categories = page.getByRole('region', { name: 'Shop by category' });
    await categories.getByRole('link', { name: 'Running' }).click();

    await expect(page).toHaveURL('/products?category=running');
    await expect(page.getByRole('heading', { level: 1, name: 'Running' })).toBeVisible();
    await expectCardNames(page, RUNNING_NAMES);
    await expect(categoryLink(page, 'Running')).toHaveAttribute('aria-current', 'page');

    await categoryLink(page, 'All').click();

    await expect(page).toHaveURL('/products');
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);
    expect((await cardNames(page)).sort()).toEqual(
      FIXTURES_NEWEST_FIRST.map((fixture) => fixture.name).sort(),
    );
  });
});
