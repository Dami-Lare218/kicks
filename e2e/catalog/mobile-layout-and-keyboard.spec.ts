import { expect, test } from '@playwright/test';

import {
  categoryLink,
  categoryNav,
  expectCardNames,
  expectVisibleFocusRing,
  fixturesInCategory,
  FIXTURES_NEWEST_FIRST,
  productCards,
  sortSelect,
  tabTo,
} from './catalog-helpers.ts';

test.describe('QA-6: On a 375px screen the catalogue fits mobile and works with the keyboard', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('the grid has 2 columns and the category links scroll sideways', async ({ page }) => {
    await page.goto('/products');
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);

    // Two columns: the first two cards share a row, the third starts a new one.
    const boxes = await Promise.all(
      [0, 1, 2].map(async (index) => productCards(page).nth(index).boundingBox()),
    );
    const [first, second, third] = boxes;
    if (!first || !second || !third) {
      throw new Error('Expected the first three cards to be rendered');
    }
    expect(Math.abs(first.y - second.y)).toBeLessThan(1);
    expect(second.x).toBeGreaterThan(first.x);
    expect(third.y).toBeGreaterThan(first.y + first.height);
    expect(Math.abs(third.x - first.x)).toBeLessThan(1);

    // The category row overflows the screen and scrolls sideways.
    const nav = categoryNav(page);
    await expect(nav).toHaveCSS('overflow-x', 'auto');
    const overflow = await nav.evaluate((element) => ({
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
    await nav.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
    });
    expect(await nav.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  });

  test('filter links, the sort select and cards work with the keyboard and show a focus ring', async ({
    page,
  }) => {
    await page.goto('/products');
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);

    // Filter link: reach it with Tab, activate it with Enter.
    const running = categoryLink(page, 'Running');
    await tabTo(page, running);
    await expectVisibleFocusRing(running);
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL('/products?category=running');
    await expectCardNames(
      page,
      fixturesInCategory('running').map((fixture) => fixture.name),
    );

    // Sort select: reach it with Tab, change it with the arrow keys.
    const sort = sortSelect(page);
    await tabTo(page, sort);
    await expectVisibleFocusRing(sort);
    await page.keyboard.press('ArrowDown');

    await expect(page).toHaveURL('/products?category=running&sort=price-asc');
    await expect(sort).toHaveValue('price-asc');

    // Card: reach it with Tab, open it with Enter.
    const firstCard = productCards(page).first();
    const href = await firstCard.getAttribute('href');
    const name = await firstCard.getByRole('heading').innerText();
    await tabTo(page, firstCard);
    await expectVisibleFocusRing(firstCard);
    await page.keyboard.press('Enter');

    // The card opens that product's detail page.
    await expect(page).toHaveURL(href ?? '');
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  });
});
