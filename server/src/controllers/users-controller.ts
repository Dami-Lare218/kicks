import type { Request, Response } from 'express';

import type { ApiSuccess, AuthResult, PublicUser, SignupInput } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { signUp } from '../services/auth-service.js';

/** POST /api/users — signup. The body was validated by `validateBody(signupSchema)`. */
export async function createUser(
  req: Request<unknown, unknown, SignupInput>,
  res: Response<ApiSuccess<AuthResult>>,
): Promise<void> {
  const result = await signUp(req.body);
  res.status(201).json({ success: true, data: result });
}

/** GET /api/users/me — the signed-in user, set by `requireAuth`. */
export function getCurrentUser(
  req: Request,
  res: Response<ApiSuccess<{ user: PublicUser }>>,
): void {
  if (!req.user) {
    throw new HttpError(401, 'Please log in to continue');
  }
  res.status(200).json({ success: true, data: { user: req.user } });
}
