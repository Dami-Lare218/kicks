import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { NextFunction, Request, Response } from 'express';

import { productListQuerySchema } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { validateQuery } from './validate-query.js';

interface FakeResponse {
  locals: Record<string, unknown>;
}

// Express's NextFunction is overloaded, so the mock uses its basic signature and is cast when passed.
const next = jest.fn<(error?: unknown) => void>();

function run(query: Record<string, unknown>): FakeResponse {
  const req = { query } as unknown as Request;
  const res: FakeResponse = { locals: {} };
  validateQuery(productListQuerySchema)(req, res as unknown as Response, next as NextFunction);
  return res;
}

/** The error passed to next(), or undefined if next() was called without one. */
function errorPassedToNext(): unknown {
  return next.mock.calls[0]?.[0];
}

beforeEach(() => {
  next.mockReset();
});

describe('validateQuery', () => {
  it('stores the parsed query in res.locals.query and calls next() with no error', () => {
    const res = run({ category: 'running', sort: 'price-asc' });

    expect(res.locals.query).toEqual({ category: 'running', sort: 'price-asc' });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it('applies the default sort when the query is empty', () => {
    const res = run({});

    expect(res.locals.query).toEqual({ sort: 'newest' });
  });

  it('strips unknown keys before the controller sees the query', () => {
    const res = run({ sort: 'newest', 'category[$ne]': 'running', page: '3' });

    expect(res.locals.query).toEqual({ sort: 'newest' });
  });

  it('passes a 400 HttpError with field errors for an invalid category and sort', () => {
    const res = run({ category: 'sandals', sort: 'cheap' });

    const error = errorPassedToNext();
    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 400, message: 'Validation failed' });
    const fieldErrors = (error as HttpError).fieldErrors ?? {};
    expect(Object.keys(fieldErrors).sort()).toEqual(['category', 'sort']);
    expect(res.locals.query).toBeUndefined();
  });

  it('rejects a repeated category (an array) with a category field error', () => {
    run({ category: ['running', 'lifestyle'] });

    const error = errorPassedToNext() as HttpError;
    expect(error.status).toBe(400);
    expect(error.fieldErrors).toHaveProperty('category');
  });

  it('rejects a MongoDB operator value with a 400', () => {
    run({ category: { $ne: 'running' } });

    const error = errorPassedToNext() as HttpError;
    expect(error.status).toBe(400);
    expect(error.fieldErrors).toHaveProperty('category');
  });

  it('calls next() exactly once on failure', () => {
    run({ sort: 'cheap' });

    expect(next).toHaveBeenCalledTimes(1);
  });
});
