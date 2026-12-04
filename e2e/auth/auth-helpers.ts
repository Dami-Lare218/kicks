import { createHmac, randomUUID } from 'node:crypto';

import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import mongoose from 'mongoose';

import { loadTestEnv } from '../support/test-env.ts';

/** localStorage key the client uses for the login token (client/src/features/auth/token-storage.ts). */
export const TOKEN_KEY = 'kicks.token';
export const VALID_PASSWORD = 'correct-horse-9';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface AuthResponse {
  success: boolean;
  data: { token: string; user: PublicUser };
}

/** A unique email per test, so tests never share data (docs/testing.md). */
export function uniqueEmail(): string {
  return `qa-${randomUUID()}@example.test`;
}

/** Creates a user through the public signup API and returns its token and user. */
export async function signUpViaApi(
  request: APIRequestContext,
  input: { name?: string; email?: string; password?: string } = {},
): Promise<{ token: string; user: PublicUser; email: string; password: string }> {
  const email = input.email ?? uniqueEmail();
  const password = input.password ?? VALID_PASSWORD;
  const response = await request.post('/api/users', {
    data: { name: input.name ?? 'QA Shopper', email, password },
  });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as AuthResponse;
  return { token: body.data.token, user: body.data.user, email, password };
}

export async function getStoredToken(page: Page): Promise<string | null> {
  return page.evaluate((key) => window.localStorage.getItem(key), TOKEN_KEY);
}

/** Puts a token in localStorage as the client would, then reloads so the session restores. */
export async function openWithToken(page: Page, token: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: TOKEN_KEY, value: token },
  );
  await page.reload();
}

export function header(page: Page): Locator {
  return page.getByRole('banner');
}

export function accountMenuTrigger(page: Page): Locator {
  return header(page).getByRole('button', { name: /account menu for/i });
}

export function logInLink(page: Page): Locator {
  return header(page).getByRole('link', { name: 'Log in' });
}

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url');
}

/** An HS256 token signed with the test-only secret that expired an hour ago. */
export function expiredTokenFor(userId: string): string {
  const now = Math.floor(Date.now() / 1000);
  const headerPart = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payloadPart = base64Url(JSON.stringify({ sub: userId, iat: now - 7200, exp: now - 3600 }));
  const signature = createHmac('sha256', loadTestEnv().jwtSecret)
    .update(`${headerPart}.${payloadPart}`)
    .digest('base64url');
  return `${headerPart}.${payloadPart}.${signature}`;
}

/** The same token with its signature altered, so verification must fail. */
export function tamperedToken(token: string): string {
  const [headerPart, payloadPart, signature = ''] = token.split('.');
  const flipped = signature.startsWith('A') ? `B${signature.slice(1)}` : `A${signature.slice(1)}`;
  return `${headerPart ?? ''}.${payloadPart ?? ''}.${flipped}`;
}

/** Counts users with an email in the verified kicks-test database (never any other). */
export async function countUsersByEmail(email: string): Promise<number> {
  const connection = await mongoose
    .createConnection(loadTestEnv().mongoUri, { serverSelectionTimeoutMS: 5000 })
    .asPromise();
  try {
    return await connection.collection('users').countDocuments({ email });
  } finally {
    await connection.close();
  }
}
