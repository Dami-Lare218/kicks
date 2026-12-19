import type { NextFunction, Request, Response } from 'express';

import { HttpError } from '../lib/http-error.js';

export const ADMIN_ONLY_MESSAGE = 'You do not have access to this page';

/**
 * Requires the signed-in user to be an admin (docs/auth.md, docs/admin.md). It
 * must run after `requireAuth`, which loads the user and their role from the
 * database: the role is never read from the token, body, query or headers.
 * Without a user it answers 401 (fail closed); a non-admin gets 403.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) {
    throw new HttpError(401, 'Please log in to continue');
  }
  if (req.user.role !== 'admin') {
    throw new HttpError(403, ADMIN_ONLY_MESSAGE);
  }
  next();
}
