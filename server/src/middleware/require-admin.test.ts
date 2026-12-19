import { describe, expect, it, jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';

import type { PublicUser } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { ADMIN_ONLY_MESSAGE, requireAdmin } from './require-admin.js';

const CUSTOMER: PublicUser = {
  id: '64b7f0c2a1b2c3d4e5f60001',
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};

const ADMIN: PublicUser = { ...CUSTOMER, id: '64b7f0c2a1b2c3d4e5f60002', role: 'admin' };

interface FakeRequest {
  user?: PublicUser;
  body?: unknown;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}

function run(req: FakeRequest): { next: jest.Mock<(error?: unknown) => void>; thrown: unknown } {
  const next = jest.fn<(error?: unknown) => void>();
  let thrown: unknown = null;
  try {
    // The middleware never touches the response object.
    requireAdmin(req as unknown as Request, {} as unknown as Response, next as NextFunction);
  } catch (error) {
    thrown = error;
  }
  return { next, thrown };
}

describe('requireAdmin', () => {
  it('lets an admin through', () => {
    const { next, thrown } = run({ user: ADMIN });

    expect(thrown).toBeNull();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('refuses a customer with 403', () => {
    const { next, thrown } = run({ user: CUSTOMER });

    expect(thrown).toBeInstanceOf(HttpError);
    expect(thrown).toMatchObject({ status: 403, message: ADMIN_ONLY_MESSAGE });
    expect(next).not.toHaveBeenCalled();
  });

  it('fails closed with 401 when requireAuth did not run', () => {
    const { next, thrown } = run({});

    expect(thrown).toMatchObject({ status: 401, message: 'Please log in to continue' });
    expect(next).not.toHaveBeenCalled();
  });

  it('ignores a role claimed in the body, query or headers', () => {
    const { next, thrown } = run({
      user: CUSTOMER,
      body: { role: 'admin' },
      query: { role: 'admin' },
      headers: { 'x-role': 'admin' },
    });

    expect(thrown).toMatchObject({ status: 403 });
    expect(next).not.toHaveBeenCalled();
  });
});
