import { rateLimit } from 'express-rate-limit';

import type { ApiFailure } from '@kicks/shared';

const WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_REQUESTS = 20;

const rateLimitedResponse: ApiFailure = {
  success: false,
  error: 'Too many checkout attempts. Please wait a few minutes and try again.',
};

/**
 * Checkout requests allowed per IP per window. The default is 20.
 * `CHECKOUT_RATE_LIMIT_MAX` can raise it only when `NODE_ENV=test` (the isolated
 * E2E environment, where every request comes from one IP); it is ignored elsewhere.
 */
export function getCheckoutRateLimitMax(env: NodeJS.ProcessEnv = process.env): number {
  const override = env.CHECKOUT_RATE_LIMIT_MAX?.trim();
  if (env.NODE_ENV !== 'test' || !override) {
    return DEFAULT_MAX_REQUESTS;
  }

  const value = Number(override);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('CHECKOUT_RATE_LIMIT_MAX must be a positive whole number.');
  }
  return value;
}

/** Limits placing orders and verifying payments per IP (docs/security.md). */
export const checkoutRateLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: getCheckoutRateLimitMax(),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: rateLimitedResponse,
});
