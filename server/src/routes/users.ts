import { Router } from 'express';

import { signupSchema } from '@kicks/shared';

import { createUser, getCurrentUser } from '../controllers/users-controller.js';
import { authRateLimit } from '../middleware/auth-rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate-body.js';

export const usersRouter = Router();

usersRouter.post('/', authRateLimit, validateBody(signupSchema), createUser);
usersRouter.get('/me', requireAuth, getCurrentUser);
