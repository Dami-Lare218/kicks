import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import express from 'express';

import type { PublicUser } from '@kicks/shared';

/**
 * The upload rate limit on the real admin router. In its own file because the
 * limiter's counter lives in the module: a small test limit (3) is set before
 * the router is loaded, and nothing else shares it. Cloudinary is mocked.
 */

process.env.UPLOAD_RATE_LIMIT_MAX = '3';

const verifyToken = jest.fn<(token: string) => string | null>();
const getUserById = jest.fn<(id: string) => Promise<PublicUser | null>>();
const upload = jest.fn<() => Promise<Record<string, unknown>>>();

jest.unstable_mockModule('../services/token-service.js', () => ({ verifyToken }));
jest.unstable_mockModule('../services/auth-service.js', () => ({ getUserById }));
jest.unstable_mockModule('cloudinary', () => ({
  v2: { config: jest.fn(), uploader: { upload } },
}));

const { adminRouter } = await import('./admin.js');
const { errorHandler } = await import('../middleware/error-handler.js');

const CUSTOMER: PublicUser = {
  id: '64b7f0c2a1b2c3d4e5f60001',
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};
const ADMIN: PublicUser = { ...CUSTOMER, id: '64b7f0c2a1b2c3d4e5f60002', role: 'admin' };
const USERS: Record<string, PublicUser> = { 'customer-token': CUSTOMER, 'admin-token': ADMIN };
const PDF = Buffer.from('%PDF-1.7\n');

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  verifyToken.mockImplementation((token) => USERS[token]?.id ?? null);
  getUserById.mockImplementation((id) =>
    Promise.resolve(Object.values(USERS).find((user) => user.id === id) ?? null),
  );
  const app = express();
  app.use('/api/admin', adminRouter);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  delete process.env.UPLOAD_RATE_LIMIT_MAX;
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

async function postUpload(token: string): Promise<{ status: number; body: unknown }> {
  const form = new FormData();
  form.append('image', new Blob([PDF], { type: 'image/jpeg' }), 'renamed.jpg');
  const response = await fetch(`${baseUrl}/api/admin/product-images`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  return { status: response.status, body: await response.json() };
}

describe('upload rate limit', () => {
  it('does not count refused customers, then limits an admin after the allowance', async () => {
    // Customers are refused by the admin guard before the limiter, so they never use it up.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await postUpload('customer-token')).status).toBe(403);
    }

    // Every attempt counts, even one refused for its file.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      expect((await postUpload('admin-token')).status).toBe(400);
    }

    const limited = await postUpload('admin-token');
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      success: false,
      error: 'Too many photo uploads. Please wait a few minutes and try again.',
    });
    expect(upload).not.toHaveBeenCalled();
  });
});
