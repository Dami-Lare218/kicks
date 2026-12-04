import { Router } from 'express';

import { loginSchema } from '@kicks/shared';

import { createSession } from '../controllers/sessions-controller.js';
import { authRateLimit } from '../middleware/auth-rate-limit.js';
import { validateBody } from '../middleware/validate-body.js';

export const sessionsRouter = Router();

sessionsRouter.post('/', authRateLimit, validateBody(loginSchema), createSession);
