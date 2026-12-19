import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';

import { adminProductCreateSchema, loginSchema, signupSchema } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { validateBody } from './validate-body.js';

interface FakeRequest {
  body: unknown;
}

// Express's NextFunction is overloaded, so the mock uses its basic signature and is cast when passed.
const next = jest.fn<(error?: unknown) => void>();

function run(
  schema: Parameters<typeof validateBody>[0],
  req: FakeRequest,
  options?: Parameters<typeof validateBody>[1],
): void {
  // The middleware never touches the response object.
  validateBody(schema, options)(
    req as unknown as Request,
    {} as unknown as Response,
    next as NextFunction,
  );
}

/** The error passed to next(), or undefined if next() was called without one. */
function errorPassedToNext(): unknown {
  return next.mock.calls[0]?.[0];
}

beforeEach(() => {
  next.mockReset();
});

describe('validateBody', () => {
  it('replaces the body with the parsed data and calls next() with no error', () => {
    const req: FakeRequest = {
      body: { name: '  Ada Obi ', email: ' ADA@Example.com', password: 'correct-horse' },
    };

    run(signupSchema, req);

    expect(req.body).toEqual({
      name: 'Ada Obi',
      email: 'ada@example.com',
      password: 'correct-horse',
    });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('strips a client-supplied role before the controller sees the body', () => {
    const req: FakeRequest = {
      body: { name: 'Ada', email: 'ada@example.com', password: 'correct-horse', role: 'admin' },
    };

    run(signupSchema, req);

    expect(req.body).not.toHaveProperty('role');
  });

  it('passes a 400 HttpError with every field error to next() for invalid input', () => {
    const original = { name: '', email: 'ada@', password: 'short' };
    const req: FakeRequest = { body: original };

    run(signupSchema, req);

    const error = errorPassedToNext();
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({
      status: 400,
      message: 'Validation failed',
      fieldErrors: {
        name: ['Enter your name'],
        email: ['Enter a valid email address'],
        password: ['Password must be at least 8 characters'],
      },
    });
    expect(req.body).toBe(original);
  });

  it('only reports the fields that are invalid', () => {
    run(loginSchema, { body: { email: 'ada@example.com', password: '' } });

    expect(errorPassedToNext()).toMatchObject({
      fieldErrors: { password: ['Enter your password'] },
    });
    expect((errorPassedToNext() as HttpError).fieldErrors).not.toHaveProperty('email');
  });

  it.each([undefined, null, 'text', 42, []])('rejects the non-object body %p with 400', (body) => {
    run(loginSchema, { body });

    expect(errorPassedToNext()).toMatchObject({ status: 400, message: 'Validation failed' });
  });
});

describe('validateBody with nested field errors', () => {
  const body = {
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    category: 'running',
    price: 100,
    variants: [
      { size: 40, stock: 1 },
      { size: 40, stock: -2 },
    ],
  };

  it('keys each error by its full path, so a variant row gets its own message', () => {
    run(adminProductCreateSchema, { body }, { nestedFieldErrors: true });

    expect(errorPassedToNext()).toMatchObject({
      status: 400,
      message: 'Validation failed',
      fieldErrors: {
        'variants.1.stock': ["Stock can't be negative"],
        'variants.1.size': ['EU 40 is listed more than once'],
      },
    });
  });

  it('keeps the first-segment format by default, as existing routes expect', () => {
    run(adminProductCreateSchema, { body });

    const fieldErrors = (errorPassedToNext() as HttpError).fieldErrors ?? {};
    expect(Object.keys(fieldErrors)).toEqual(['variants']);
  });
});
