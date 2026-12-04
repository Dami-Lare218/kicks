import type { NextFunction, Request, Response } from 'express';

import { HttpError } from '../lib/http-error.js';
import { getUserById } from '../services/auth-service.js';
import { verifyToken } from '../services/token-service.js';

const BEARER_PREFIX = 'Bearer ';

/**
 * Requires a valid `Authorization: Bearer <token>` header. Loads the user from
 * the database (so a deleted account is rejected) and attaches it to `req.user`.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.get('authorization');
  const token = header?.startsWith(BEARER_PREFIX) ? header.slice(BEARER_PREFIX.length).trim() : '';
  const userId = token ? verifyToken(token) : null;
  const user = userId ? await getUserById(userId) : null;

  if (!user) {
    throw new HttpError(401, 'Please log in to continue');
  }

  req.user = user;
  next();
}
