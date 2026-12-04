import { expect, test } from '@playwright/test';

test.describe('QA-3: Signup with an empty name, "ada@" as the email and a 5-character password', () => {
  test('shows an inline error under each field, client-side, before any request is sent', async ({
    page,
  }) => {
    let signupRequests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/users') && request.method() === 'POST') {
        signupRequests += 1;
      }
    });

    await page.goto('/signup');
    await page.getByLabel('Name').fill('');
    await page.getByLabel('Email').fill('ada@');
    await page.getByLabel('Password').fill('abcde');
    await page.getByRole('button', { name: 'Create account' }).click();

    for (const field of ['Name', 'Email', 'Password']) {
      const input = page.getByLabel(field);
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(input).toHaveAccessibleDescription(/.+/);
    }
    await expect(page.locator('#name-error')).toBeVisible();
    await expect(page.locator('#email-error')).toBeVisible();
    await expect(page.locator('#password-error')).toBeVisible();
    expect(signupRequests).toBe(0);
  });

  test('a direct API call gets 400 with fieldErrors for name, email and password', async ({
    request,
  }) => {
    const response = await request.post('/api/users', {
      data: { name: '', email: 'ada@', password: 'abcde' },
    });

    expect(response.status()).toBe(400);
    const body = (await response.json()) as {
      success: boolean;
      fieldErrors?: Record<string, string[]>;
    };
    expect(body.success).toBe(false);
    expect(Object.keys(body.fieldErrors ?? {})).toEqual(
      expect.arrayContaining(['name', 'email', 'password']),
    );
  });
});
