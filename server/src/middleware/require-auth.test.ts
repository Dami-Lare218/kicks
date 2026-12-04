import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';

import type { PublicUser } from '@kicks/shared';

const verifyToken = jest.fn<(token: string) => string | null>();
const getUserById = jest.fn<(id: string) => Promise<PublicUser | null>>();

jest.unstable_mockModule('../services/token-service.js', () => ({ verifyToken }));
jest.unstable_mockModule('../services/auth-service.js', () => ({ getUserById }));

const { requireAuth } = await import('./require-auth.js');

const USER_ID = '665f1c2b9d3e4a0012345678';
const USER: PublicUser = {
  id: USER_ID,
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};

interface FakeRequest {
  user?: PublicUser;
  get: (name: string) => string | undefined;
}

/** A request whose only header is the given Authorization value. */
function requestWith(authorization?: string): FakeRequest {
  return {
    get: (name: string) => (name.toLowerCase() === 'authorization' ? authorization : undefined),
  };
}

// Express's NextFunction is overloaded, so the mock uses its basic signature and is cast when passed.
type NextMock = (error?: unknown) => void;

const next = jest.fn<NextMock>();

async function runRequireAuth(req: FakeRequest, nextFn: NextMock): Promise<void> {
  // The middleware never touches the response object.
  await requireAuth(req as unknown as Request, {} as unknown as Response, nextFn as NextFunction);
}

beforeEach(() => {
  verifyToken.mockReset();
  getUserById.mockReset();
  next.mockReset();
});

describe('requireAuth', () => {
  it('attaches the user and calls next() for a valid Bearer token', async () => {
    verifyToken.mockReturnValue(USER_ID);
    getUserById.mockResolvedValue(USER);
    const req = requestWith('Bearer valid.token.value');

    await runRequireAuth(req, next);

    expect(verifyToken).toHaveBeenCalledWith('valid.token.value');
    expect(getUserById).toHaveBeenCalledWith(USER_ID);
    expect(req.user).toEqual(USER);
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('trims whitespace around the token', async () => {
    verifyToken.mockReturnValue(USER_ID);
    getUserById.mockResolvedValue(USER);

    await runRequireAuth(requestWith('Bearer   valid.token.value  '), next);

    expect(verifyToken).toHaveBeenCalledWith('valid.token.value');
  });

  it('rejects a request with no Authorization header with 401', async () => {
    const req = requestWith(undefined);

    await expect(runRequireAuth(req, next)).rejects.toMatchObject({
      status: 401,
      message: 'Please log in to continue',
    });
    expect(verifyToken).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });

  it.each(['Basic dXNlcjpwYXNz', 'Token abc.def.ghi', 'bearer abc.def.ghi', 'abc.def.ghi'])(
    'rejects the non-Bearer header %p with 401 without verifying it',
    async (header) => {
      await expect(runRequireAuth(requestWith(header), next)).rejects.toMatchObject({
        status: 401,
      });
      expect(verifyToken).not.toHaveBeenCalled();
      expect(next).not.toHaveBeenCalled();
    },
  );

  it('rejects an empty Bearer token with 401', async () => {
    await expect(runRequireAuth(requestWith('Bearer    '), next)).rejects.toMatchObject({
      status: 401,
    });
    expect(verifyToken).not.toHaveBeenCalled();
  });

  it('rejects an invalid, tampered or expired token with 401 without loading a user', async () => {
    verifyToken.mockReturnValue(null);
    const req = requestWith('Bearer expired.or.tampered');

    await expect(runRequireAuth(req, next)).rejects.toMatchObject({ status: 401 });
    expect(getUserById).not.toHaveBeenCalled();
    expect(req.user).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });

  it('rejects a valid token whose user no longer exists with 401', async () => {
    verifyToken.mockReturnValue(USER_ID);
    getUserById.mockResolvedValue(null);
    const req = requestWith('Bearer valid.token.value');

    await expect(runRequireAuth(req, next)).rejects.toMatchObject({ status: 401 });
    expect(req.user).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });

  it('takes the role from the database, not from the token or request', async () => {
    verifyToken.mockReturnValue(USER_ID);
    getUserById.mockResolvedValue({ ...USER, role: 'admin' });
    const req = requestWith('Bearer valid.token.value');

    await runRequireAuth(req, next);

    expect(req.user?.role).toBe('admin');
  });
});
