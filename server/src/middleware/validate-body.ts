import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { z } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

/**
 * Validates `req.body` against a shared Zod schema at the route boundary.
 * On success the body is replaced with the parsed data, so unknown keys
 * (for example a client-supplied `role`) never reach the controller.
 */
export function validateBody(schema: z.ZodType): RequestHandler {
  return function validateBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const { fieldErrors } = z.flattenError(result.error);
      next(new HttpError(400, 'Validation failed', fieldErrors));
      return;
    }
    req.body = result.data;
    next();
  };
}
