import type { Request, Response } from 'express';

import type { ApiSuccess, AuthResult, LoginInput } from '@kicks/shared';

import { logIn } from '../services/auth-service.js';

/** POST /api/sessions — login. The body was validated by `validateBody(loginSchema)`. */
export async function createSession(
  req: Request<unknown, unknown, LoginInput>,
  res: Response<ApiSuccess<AuthResult>>,
): Promise<void> {
  const result = await logIn(req.body);
  res.status(200).json({ success: true, data: result });
}
