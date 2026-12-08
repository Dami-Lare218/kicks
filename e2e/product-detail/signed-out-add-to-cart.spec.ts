import { expect, test, type Page } from '@playwright/test';

import { signUpViaApi, uniqueEmail, VALID_PASSWORD } from '../auth/auth-helpers.ts';
import {
  addToCartButton,
  expectNoSizeSelected,
  expectProductLoaded,
  pickSize,
  sizeRadio,
} from './product-detail-helpers.ts';

const PRODUCT_PATH = '/products/stride-runner-2';

/** Signed out on Stride Runner 2: no size → "Choose a size first"; size 40 → sent to /login. */
async function addToCartSignedOut(page: Page): Promise<void> {
  await page.goto(PRODUCT_PATH);
  await expectProductLoaded(page, 'Stride Runner 2');

  await addToCartButton(page).click();
  await expect(page.getByText('Choose a size first.', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(PRODUCT_PATH);

  await pickSize(page, 40);
  await addToCartButton(page).click();

  await expect(page).toHaveURL('/login');
}

/** Back on the product with size 40 selected and `?size` removed from the URL. */
async function expectBackWithSize40(page: Page): Promise<void> {
  await expect(page).toHaveURL(PRODUCT_PATH);
  await expectProductLoaded(page, 'Stride Runner 2');
  await expect(sizeRadio(page, 40)).toBeChecked();
  expect(new URL(page.url()).search).toBe('');
}

test.describe('QA-3: A signed-out visitor must pick a size, logs in or signs up, and comes back with the size restored', () => {
  test('logging in returns to the product with size 40 selected', async ({ page, request }) => {
    const { email, password } = await signUpViaApi(request);

    await addToCartSignedOut(page);

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();

    await expectBackWithSize40(page);
  });

  test('switching to sign-up and creating an account returns to the product with size 40 selected', async ({
    page,
  }) => {
    await addToCartSignedOut(page);

    await page.getByRole('link', { name: 'Create an account' }).click();
    await expect(page).toHaveURL('/signup');

    await page.getByLabel('Name').fill('QA Shopper');
    await page.getByLabel('Email').fill(uniqueEmail());
    await page.getByLabel('Password').fill(VALID_PASSWORD);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expectBackWithSize40(page);
  });

  for (const [label, value] of [
    ['a sold-out size (42)', '42'],
    ['a size the product does not have (99)', '99'],
    ['a value that is not a size (abc)', 'abc'],
  ] as const) {
    test(`opening the product with ${label} in ?size selects nothing`, async ({ page }) => {
      await page.goto(`${PRODUCT_PATH}?size=${value}`);
      await expectProductLoaded(page, 'Stride Runner 2');

      await expectNoSizeSelected(page);
      await expect(page).toHaveURL(PRODUCT_PATH);
    });
  }
});
