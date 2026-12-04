import { expect, test } from '@playwright/test';

import {
  expiredTokenFor,
  getStoredToken,
  logInLink,
  openWithToken,
  signUpViaApi,
  tamperedToken,
  uniqueEmail,
  VALID_PASSWORD,
  type PublicUser,
} from './auth-helpers.ts';

test.describe('QA-5: A crafted "role": "admin" signup is still a customer; GET /api/users/me rejects missing, tampered and expired tokens', () => {
  test('a crafted signup body containing "role": "admin" still creates a customer', async ({
    request,
  }) => {
    const response = await request.post('/api/users', {
      data: { name: 'Crafty', email: uniqueEmail(), password: VALID_PASSWORD, role: 'admin' },
    });
    expect(response.status()).toBe(201);
    const body = (await response.json()) as { data: { token: string; user: PublicUser } };
    expect(body.data.user.role).toBe('customer');

    const me = await request.get('/api/users/me', {
      headers: { Authorization: `Bearer ${body.data.token}` },
    });
    expect(((await me.json()) as { data: { user: PublicUser } }).data.user.role).toBe('customer');
  });

  test('GET /api/users/me returns 401 with no token, a tampered token or an expired token', async ({
    request,
  }) => {
    const { token, user } = await signUpViaApi(request);

    const noToken = await request.get('/api/users/me');
    expect(noToken.status()).toBe(401);

    const tampered = await request.get('/api/users/me', {
      headers: { Authorization: `Bearer ${tamperedToken(token)}` },
    });
    expect(tampered.status()).toBe(401);

    const expired = await request.get('/api/users/me', {
      headers: { Authorization: `Bearer ${expiredTokenFor(user.id)}` },
    });
    expect(expired.status()).toBe(401);
  });

  test('the client clears a tampered token and shows Log in', async ({ page, request }) => {
    const { token } = await signUpViaApi(request);

    await openWithToken(page, tamperedToken(token));

    await expect(logInLink(page)).toBeVisible();
    await expect.poll(() => getStoredToken(page)).toBeNull();
  });

  test('the client clears an expired token and shows Log in', async ({ page, request }) => {
    const { user } = await signUpViaApi(request);

    await openWithToken(page, expiredTokenFor(user.id));

    await expect(logInLink(page)).toBeVisible();
    await expect.poll(() => getStoredToken(page)).toBeNull();
  });
});
