import { expect, test } from '@playwright/test';

import { productCard } from '../catalog/catalog-helpers.ts';
import { fixture, sizeGroup, sizeRadio } from './product-detail-helpers.ts';

const STRIDE = fixture('stride-runner-2');
const SOLD_OUT = [39, 42, 45];
const IN_STOCK = [40, 41, 43, 44];

test.describe('QA-1: A visitor clicks the Stride Runner 2 card and sees the full product detail', () => {
  test('photo with 2 thumbnails that swap the main photo, name, category, price, description and EU sizes 39–45 with 39, 42 and 45 sold out', async ({
    page,
  }) => {
    await page.goto('/products');
    await productCard(page, STRIDE.name).click();

    await expect(page).toHaveURL('/products/stride-runner-2');
    await expect(page.getByRole('heading', { level: 1, name: 'Stride Runner 2' })).toBeVisible();

    const main = page.getByRole('main');
    await expect(main.getByRole('link', { name: 'Running', exact: true })).toHaveAttribute(
      'href',
      '/products?category=running',
    );
    await expect(main.getByText('₦85,000', { exact: true })).toBeVisible();
    await expect(main.getByText(STRIDE.description, { exact: true })).toBeVisible();

    // Main photo plus 2 thumbnails; clicking the second thumbnail swaps the main photo.
    const mainPhoto = main.getByRole('img', { name: /^Stride Runner 2, photo \d of 2$/ });
    await expect(mainPhoto).toHaveAccessibleName('Stride Runner 2, photo 1 of 2');
    await expect(mainPhoto).toHaveAttribute('src', STRIDE.imageUrl);

    const thumbnails = main.getByRole('button', { name: /^Show photo \d of 2$/ });
    await expect(thumbnails).toHaveCount(2);
    await expect(thumbnails.first()).toHaveAttribute('aria-pressed', 'true');

    await thumbnails.nth(1).click();

    await expect(mainPhoto).toHaveAccessibleName('Stride Runner 2, photo 2 of 2');
    await expect(mainPhoto).toHaveAttribute('src', STRIDE.images[0] ?? '');
    await expect(thumbnails.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(thumbnails.first()).toHaveAttribute('aria-pressed', 'false');

    // EU sizes 39–45 in order; 39, 42 and 45 disabled and announced as sold out.
    const radios = sizeGroup(page).getByRole('radio');
    const expectedNames = [
      'EU 39, sold out',
      'EU 40',
      'EU 41',
      'EU 42, sold out',
      'EU 43',
      'EU 44',
      'EU 45, sold out',
    ];
    await expect(radios).toHaveCount(expectedNames.length);
    for (const [index, name] of expectedNames.entries()) {
      await expect(radios.nth(index)).toHaveAccessibleName(name);
    }
    for (const size of SOLD_OUT) {
      await expect(sizeRadio(page, size)).toBeDisabled();
    }
    for (const size of IN_STOCK) {
      await expect(sizeRadio(page, size)).toBeEnabled();
    }
  });
});
