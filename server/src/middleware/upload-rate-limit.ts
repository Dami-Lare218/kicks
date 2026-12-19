import { rateLimit } from 'express-rate-limit';

import type { ApiFailure } from '@kicks/shared';

const WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_REQUESTS = 30;

const rateLimitedResponse: ApiFailure = {
  success: false,
  error: 'Too many photo uploads. Please wait a few minutes and try again.',
};

/**
 * Photo uploads allowed per IP per window. The default is 30.
 * `UPLOAD_RATE_LIMIT_MAX` can change it only when `NODE_ENV=test` (the isolated
 * test environments); it is ignored elsewhere.
 */
export function getUploadRateLimitMax(env: NodeJS.ProcessEnv = process.env): number {
  const override = env.UPLOAD_RATE_LIMIT_MAX?.trim();
  if (env.NODE_ENV !== 'test' || !override) {
    return DEFAULT_MAX_REQUESTS;
  }

  const value = Number(override);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error('UPLOAD_RATE_LIMIT_MAX must be a positive whole number.');
  }
  return value;
}

/**
 * Limits admin photo uploads per IP (plans/feat/admin-products.md, Phase 3),
 * so a stolen admin token cannot fill the Cloudinary account. It runs after
 * the admin check, so refused requests never count against an admin.
 */
export const uploadRateLimit = rateLimit({
  windowMs: WINDOW_MS,
  limit: getUploadRateLimitMax(),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: rateLimitedResponse,
});
