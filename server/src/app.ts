import express, { type Express } from 'express';

import { errorHandler } from './middleware/error-handler.js';
import { apiRouter } from './routes/index.js';

/**
 * Creates the Express application instance: JSON parsing, the `/api` routes,
 * then the single error handler, which must be registered last.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());

  app.use('/api', apiRouter);

  app.use(errorHandler);

  return app;
}
