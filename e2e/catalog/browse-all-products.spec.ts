import { expect, test } from '@playwright/test';

import {
  cardNames,
  FIXTURES_NEWEST_FIRST,
  isProductsApi,
  productCard,
  productCards,
} from './catalog-helpers.ts';

interface ProductsBody {
  success: boolean;
  data: { products: { slug: string }[] };
}

test.describe('QA-1: A signed-out visitor opens /products and sees every seeded product, then opens a card', () => {
  test('the grid shows every product with photo, name, ₦ price and sizes, and a card opens its placeholder page', async ({
    page,
    request,
  }) => {
    const responsePromise = page.waitForResponse((response) =>
      isProductsApi(new URL(response.url())),
    );
    await page.goto('/products');
    const response = await responsePromise;

    expect(response.status()).toBe(200);
    const body = (await response.json()) as ProductsBody;
    expect(body.success).toBe(true);
    expect(body.data.products.map((product) => product.slug).sort()).toEqual(
      FIXTURES_NEWEST_FIRST.map((fixture) => fixture.slug).sort(),
    );

    await expect(page.getByRole('heading', { level: 1, name: 'All shoes' })).toBeVisible();
    await expect(productCards(page)).toHaveCount(FIXTURES_NEWEST_FIRST.length);
    expect((await cardNames(page)).sort()).toEqual(
      FIXTURES_NEWEST_FIRST.map((fixture) => fixture.name).sort(),
    );

    for (const fixture of FIXTURES_NEWEST_FIRST) {
      const card = productCard(page, fixture.name);
      await expect(card).toHaveAttribute('href', `/products/${fixture.slug}`);

      // Photo: the fixture image, served by the client.
      await expect(card.locator('img')).toHaveAttribute('src', fixture.imageUrl);
      const image = await request.get(fixture.imageUrl);
      expect(image.status()).toBe(200);

      // ₦ price, converted from kobo.
      const priceText = await card.locator('p').innerText();
      expect(priceText).toContain('₦');
      expect(Number(priceText.replace(/[^\d]/g, ''))).toBe(fixture.price / 100);

      // Every EU size, sold-out sizes struck through and announced as sold out.
      const sizes = card.getByRole('listitem');
      await expect(sizes).toHaveCount(fixture.variants.length);
      for (const variant of fixture.variants) {
        const inStock = variant.stock > 0;
        const label = inStock ? `size ${variant.size}` : `size ${variant.size}, sold out`;
        const size = sizes.filter({ hasText: new RegExp(`^${variant.size}${label}$`) });
        await expect(size).toHaveCount(1);
        await expect(size).toHaveCSS('text-decoration-line', inStock ? 'none' : 'line-through');
      }

      // "Sold out" badge only on the product with no size in stock.
      const fullySoldOut = fixture.variants.every((variant) => variant.stock === 0);
      await expect(card.getByText('Sold out', { exact: true })).toHaveCount(fullySoldOut ? 1 : 0);
    }

    const target = FIXTURES_NEWEST_FIRST[0];
    if (!target) {
      throw new Error('No product fixtures');
    }
    await productCard(page, target.name).click();

    // The card opens that product's detail page.
    await expect(page).toHaveURL(`/products/${target.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: target.name })).toBeVisible();
  });
});
