import { expect, test } from '@playwright/test';

import {
  cardPricesInKobo,
  categoryLink,
  expectCardNames,
  fixturesInCategory,
  sortSelect,
} from './catalog-helpers.ts';

const RUNNING = fixturesInCategory('running');
const RUNNING_PRICE_ASC = [...RUNNING].sort((a, b) => a.price - b.price);
const RUNNING_PRICE_DESC = [...RUNNING_PRICE_ASC].reverse();

test.describe('QA-3: The visitor sorts by price low to high, then high to low, within a category', () => {
  test('prices are ascending then descending, the URL keeps category and sort, and a reload keeps the view', async ({
    page,
  }) => {
    await page.goto('/products?category=running');
    await expectCardNames(
      page,
      RUNNING.map((fixture) => fixture.name),
    );

    await sortSelect(page).selectOption({ label: 'Price: low to high' });

    await expect(page).toHaveURL('/products?category=running&sort=price-asc');
    await expectCardNames(
      page,
      RUNNING_PRICE_ASC.map((fixture) => fixture.name),
    );
    const ascending = await cardPricesInKobo(page);
    expect(ascending).toEqual([...ascending].sort((a, b) => a - b));
    expect(ascending).toEqual(RUNNING_PRICE_ASC.map((fixture) => fixture.price));

    await sortSelect(page).selectOption({ label: 'Price: high to low' });

    await expect(page).toHaveURL('/products?category=running&sort=price-desc');
    await expectCardNames(
      page,
      RUNNING_PRICE_DESC.map((fixture) => fixture.name),
    );
    const descending = await cardPricesInKobo(page);
    expect(descending).toEqual([...descending].sort((a, b) => b - a));
    expect(descending).toEqual(RUNNING_PRICE_DESC.map((fixture) => fixture.price));

    await page.reload();

    await expect(page).toHaveURL('/products?category=running&sort=price-desc');
    await expect(page.getByRole('heading', { level: 1, name: 'Running' })).toBeVisible();
    await expect(categoryLink(page, 'Running')).toHaveAttribute('aria-current', 'page');
    await expect(sortSelect(page)).toHaveValue('price-desc');
    await expectCardNames(
      page,
      RUNNING_PRICE_DESC.map((fixture) => fixture.name),
    );
    expect(await cardPricesInKobo(page)).toEqual(
      RUNNING_PRICE_DESC.map((fixture) => fixture.price),
    );
  });
});
