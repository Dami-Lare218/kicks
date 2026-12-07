import { expect, test, type Page, type Route } from '@playwright/test';

import { expectCardNames, FIXTURES_NEWEST_FIRST, isProductsApi } from './catalog-helpers.ts';

type Failure = (route: Route) => Promise<void>;

const ALL_NAMES_NEWEST_FIRST = FIXTURES_NEWEST_FIRST.map((fixture) => fixture.name);

/**
 * Holds every products request until `release()` and then answers it with `fail`,
 * so the loading skeleton can be checked. After `recover()` requests reach the real test API.
 */
async function interceptProducts(
  page: Page,
  fail: Failure,
): Promise<{ release: () => void; recover: () => void }> {
  let failing = true;
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route(isProductsApi, async (route) => {
    if (!failing) {
      await route.continue();
      return;
    }
    await gate;
    // A request the app already cancelled (for example by a newer one) can't be answered.
    await fail(route).catch(() => undefined);
  });

  return {
    release,
    recover: () => {
      failing = false;
    },
  };
}

async function expectLoadingThenErrorThenRetryRecovers(page: Page, fail: Failure): Promise<void> {
  const { release, recover } = await interceptProducts(page, fail);

  await page.goto('/products');

  // Skeleton while the request is pending.
  await expect(page.getByRole('status').filter({ hasText: 'Loading shoes' })).toBeAttached();
  await expect(page.locator('[aria-busy="true"]')).toBeVisible();

  release();

  const alert = page.getByRole('alert');
  await expect(alert.getByRole('heading', { name: "We couldn't load shoes." })).toBeVisible();
  const tryAgain = alert.getByRole('button', { name: 'Try again' });
  await expect(tryAgain).toBeVisible();

  // The API responds again: Try again refetches and shows the grid.
  recover();
  const refetch = page.waitForResponse((response) => isProductsApi(new URL(response.url())));
  await tryAgain.click();
  expect((await refetch).status()).toBe(200);

  await expectCardNames(page, ALL_NAMES_NEWEST_FIRST);
  await expect(page.getByRole('alert')).toHaveCount(0);
}

test.describe('QA-5: The products request fails (500 or unreachable), then Try again recovers', () => {
  test('a 500 response shows the skeleton, then the error state, and Try again shows the grid', async ({
    page,
  }) => {
    await expectLoadingThenErrorThenRetryRecovers(page, async (route) => {
      await route.fulfill({
        status: 500,
        json: { success: false, error: 'Something went wrong. Please try again.' },
      });
    });
  });

  test('an unreachable server shows the skeleton, then the error state, and Try again shows the grid', async ({
    page,
  }) => {
    await expectLoadingThenErrorThenRetryRecovers(page, async (route) => {
      await route.abort('connectionrefused');
    });
  });
});
