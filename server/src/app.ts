import express, { type Express } from 'express';

/**
 * Creates the Express application instance.
 * Middleware and routes are registered here in later project phases.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json());

  return app;
}
