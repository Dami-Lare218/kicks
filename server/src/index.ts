import type { Server } from 'node:http';

import { createApp } from './app.js';
import { connectToDatabase, disconnectFromDatabase } from './config/database.js';
import { getJwtSecret } from './services/token-service.js';

const DEFAULT_PORT = 5000;
const port = Number(process.env.PORT ?? DEFAULT_PORT);

async function shutdown(server: Server, signal: string): Promise<void> {
  console.log(`[server] ${signal} received, shutting down`);
  server.close();
  await disconnectFromDatabase();
  process.exit(0);
}

async function startServer(): Promise<void> {
  try {
    // Fail fast on a missing or weak JWT secret before any request can need it.
    getJwtSecret();
    await connectToDatabase();
  } catch (error) {
    console.error(
      `[server] startup aborted: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(port, () => {
    console.log(`[server] listening on http://localhost:${port}`);
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void shutdown(server, signal);
    });
  }
}

await startServer();
