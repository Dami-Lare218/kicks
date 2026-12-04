import { rateLimit } from 'express-rate-limit';

import type { ApiFailure } from '@kicks/shared';

const WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 10;

const rateLimitedResponse: ApiFailure = {
  success: false,
  error: 'Too many attempts. Please wait a few minutes and try again.',
};

/**
 * Attempts allowed per IP per window. The default is 10. `AUTH_RATE_LIMIT_MAX`
 * can raise it only when `NODE_ENV=test` (the isolated E2E environment, where
 * every request comes from one IP); in any other environment it is ignored.
 */
export function getAuthRateLimitMax(env: NodeJS.ProcessEnv = process.env): number {
  const override = env.AUTH_RATE_LIMIT_MAX?.trim();
  if (env.NODE_ENV !== 'test' || !override) {
    return DEFAULT_MAX_ATTEMPTS;
  }

  const value = Number(override);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('AUTH_RATE_LIMIT_MAX must be a positive whole number.');
  }
  return value;
}

/** Limits signup and login attempts per IP (docs/security.md). */
export const authRateLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: getAuthRateLimitMax(),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: rateLimitedResponse,
});
