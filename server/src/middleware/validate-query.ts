import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { z } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

/**
 * Validates `req.query` against a shared Zod schema at the route boundary.
 * Express 5 makes `req.query` read-only, so the parsed query (defaults applied,
 * unknown keys stripped) is stored in `res.locals.query` for the controller.
 */
export function validateQuery(schema: z.ZodType): RequestHandler {
  return function validateQueryMiddleware(req: Request, res: Response, next: NextFunction): void {
    const result = schema.safeParse(req.query);
    if (!result.success) {
      const { fieldErrors } = z.flattenError(result.error);
      next(new HttpError(400, 'Validation failed', fieldErrors));
      return;
    }
    res.locals.query = result.data;
    next();
  };
}
