import type { NextFunction, Request, RequestHandler, Response } from 'express';

import { fieldErrorsByPath, z } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

export interface ValidateBodyOptions {
  /**
   * Key field errors by their full path (`variants.2.size`) instead of the first
   * segment only (`variants`), so a form can show each message beside the exact
   * row. Off by default, so existing routes keep their error format.
   */
  nestedFieldErrors?: boolean;
}

/**
 * Validates `req.body` against a shared Zod schema at the route boundary.
 * On success the body is replaced with the parsed data, so unknown keys
 * (for example a client-supplied `role`) never reach the controller.
 */
export function validateBody(schema: z.ZodType, options: ValidateBodyOptions = {}): RequestHandler {
  return function validateBodyMiddleware(req: Request, _res: Response, next: NextFunction): void {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const fieldErrors = options.nestedFieldErrors
        ? fieldErrorsByPath(result.error)
        : z.flattenError(result.error).fieldErrors;
      next(new HttpError(400, 'Validation failed', fieldErrors));
      return;
    }
    req.body = result.data;
    next();
  };
}
