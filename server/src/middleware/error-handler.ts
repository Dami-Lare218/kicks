import type { NextFunction, Request, Response } from 'express';

import type { ApiFailure } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';

const GENERIC_MESSAGE = 'Something went wrong. Please try again.';

/** Responds 404 in the standard format for any unmatched `/api` route. */
export function apiNotFound(_req: Request, res: Response<ApiFailure>): void {
  res.status(404).json({ success: false, error: 'Not found' });
}

function isMalformedJsonError(error: unknown): boolean {
  return error instanceof SyntaxError && 'status' in error && error.status === 400;
}

/**
 * The single error handler (docs/errors-and-validation.md). Expected errors keep
 * their safe message; anything else is logged in full here and the client only
 * gets a generic message, never the raw error or a stack trace.
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response<ApiFailure>,
  // Express recognises error handlers by their four parameters.
  _next: NextFunction,
): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({
      success: false,
      error: error.message,
      ...(error.fieldErrors ? { fieldErrors: error.fieldErrors } : {}),
      ...(error.orderId ? { orderId: error.orderId } : {}),
    });
    return;
  }

  if (isMalformedJsonError(error)) {
    res.status(400).json({ success: false, error: 'Request body must be valid JSON' });
    return;
  }

  console.error(`[server] unhandled error on ${req.method} ${req.originalUrl}`, error);
  res.status(500).json({ success: false, error: GENERIC_MESSAGE });
}
