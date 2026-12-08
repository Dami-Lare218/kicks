import { Router } from 'express';

import { apiNotFound } from '../middleware/error-handler.js';
import { cartRouter } from './cart.js';
import { productsRouter } from './products.js';
import { sessionsRouter } from './sessions.js';
import { usersRouter } from './users.js';

/** Every API route, mounted under `/api` in app.ts. */
export const apiRouter = Router();

apiRouter.use('/products', productsRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/sessions', sessionsRouter);
apiRouter.use('/cart', cartRouter);
apiRouter.use(apiNotFound);
