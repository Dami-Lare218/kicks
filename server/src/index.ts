import type { Server } from 'node:http';

import { createApp } from './app.js';
import { connectToDatabase, disconnectFromDatabase } from './config/database.js';
import { getCloudinaryUploadConfig } from './services/cloudinary-config.js';
import { getFlutterwaveConfig } from './services/payment-config.js';
import {
  startReservationSweeper,
  stopReservationSweeper,
  sweepExpiredReservations,
} from './services/reservation-sweeper.js';
import { getJwtSecret } from './services/token-service.js';

const DEFAULT_PORT = 5000;
const port = Number(process.env.PORT ?? DEFAULT_PORT);

async function shutdown(server: Server, signal: string): Promise<void> {
  console.log(`[server] ${signal} received, shutting down`);
  server.close();
  stopReservationSweeper();
  await disconnectFromDatabase();
  process.exit(0);
}

async function startServer(): Promise<void> {
  try {
    // Fail fast on a missing or weak JWT secret before any request can need it.
    getJwtSecret();
    // Fail fast on missing Flutterwave settings, or a live key outside production.
    getFlutterwaveConfig();
    // Fail fast on a malformed Cloudinary value. Missing values only turn photo
    // upload off (503); the rest of the API keeps working.
    const cloudinaryReady = getCloudinaryUploadConfig() !== null;
    console.log(`[images] photo upload ${cloudinaryReady ? 'enabled' : 'not configured'}`);
    await connectToDatabase();
  } catch (error) {
    console.error(
      `[server] startup aborted: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
    process.exit(1);
  }

  // Recover anything a crash left behind (expired holds, unfinished commits,
  // releases and cart reconciliations), then keep sweeping on an interval.
  try {
    await sweepExpiredReservations();
  } catch (error) {
    console.error(
      `[reservations] startup recovery failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
    );
  }
  startReservationSweeper();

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
