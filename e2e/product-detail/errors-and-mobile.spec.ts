import { expect, test } from '@playwright/test';

import { expectVisibleFocusRing, tabTo } from '../catalog/catalog-helpers.ts';
import {
  addToCartButton,
  expectProductLoaded,
  isProductDetailApi,
  sizeRadio,
  sizeTile,
} from './product-detail-helpers.ts';

test.describe('QA-6: A failed product request recovers with Try again, and at 375px the page stacks and works with the keyboard', () => {
  test('a 500 shows the error state and Try again loads the product', async ({ page }) => {
    let failing = true;
    await page.route(isProductDetailApi, async (route) => {
      if (failing) {
        await route.fulfill({
          status: 500,
          json: { success: false, error: 'Something went wrong. Please try again.' },
        });
        return;
      }
      await route.continue();
    });

    await page.goto('/products/stride-runner-2');

    const alert = page.getByRole('alert');
    await expect(alert.getByRole('heading', { name: "We couldn't load this shoe." })).toBeVisible();

    failing = false;
    await alert.getByRole('button', { name: 'Try again' }).click();

    await expectProductLoaded(page, 'Stride Runner 2');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test.describe('at 375px', () => {
    test.use({ viewport: { width: 375, height: 812 } });

    test('the gallery stacks above the details with no horizontal overflow', async ({ page }) => {
      await page.goto('/products/stride-runner-2');
      await expectProductLoaded(page, 'Stride Runner 2');

      const photo = await page
        .getByRole('img', { name: /^Stride Runner 2, photo 1 of 2$/ })
        .boundingBox();
      const heading = await page
        .getByRole('heading', { level: 1, name: 'Stride Runner 2' })
        .boundingBox();
      if (!photo || !heading) {
        throw new Error('Expected the photo and the heading to be rendered');
      }
      expect(heading.y).toBeGreaterThanOrEqual(photo.y + photo.height);
      expect(photo.x + photo.width).toBeLessThanOrEqual(375);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });

    test('size tiles and Add to cart work with the keyboard and show a focus ring', async ({
      page,
    }) => {
      await page.goto('/products/stride-runner-2');
      await expectProductLoaded(page, 'Stride Runner 2');

      // Tab into the size group: focus lands on the first available size (40), with a ring on its tile.
      const size40 = sizeRadio(page, 40);
      await tabTo(page, size40);
      await expect(size40).toBeFocused();
      await expect(sizeTile(page, 40)).toHaveCSS('outline-style', 'solid');
      await expect(sizeTile(page, 40)).toHaveCSS('outline-width', '3px');

      // Space selects it, ArrowRight moves the selection to 41.
      await page.keyboard.press('Space');
      await expect(size40).toBeChecked();
      await page.keyboard.press('ArrowRight');
      await expect(sizeRadio(page, 41)).toBeChecked();

      // Add to cart: reach it with Tab, activate it with Enter (signed out → login).
      const button = addToCartButton(page);
      await tabTo(page, button);
      await expectVisibleFocusRing(button);
      await page.keyboard.press('Enter');

      await expect(page).toHaveURL('/login');
    });
  });
});
