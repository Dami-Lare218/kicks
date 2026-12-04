import mongoose, { type Mongoose } from 'mongoose';

/** Fail fast in development instead of waiting the driver's default 30 seconds. */
const SERVER_SELECTION_TIMEOUT_MS = 5000;

/**
 * The single cached connection (docs/database.md). Caching the promise, not the
 * resolved value, means concurrent callers share one in-flight connection attempt.
 */
let connectionPromise: Promise<Mongoose> | null = null;
let listenersRegistered = false;

/** Masks `user:password@` in any text, so credentials never reach the logs. */
function redactCredentials(text: string): string {
  return text.replace(/\/\/[^/@\s]+@/g, '//<credentials>@');
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return redactCredentials(`${error.name}: ${error.message}`);
  }
  return 'Unknown error';
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is not set. Copy server/.env.example to server/.env and set it.');
  }
  return uri;
}

function registerConnectionListeners(): void {
  if (listenersRegistered) {
    return;
  }
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    console.log('[database] connected to MongoDB');
  });
  mongoose.connection.on('disconnected', () => {
    console.warn('[database] disconnected from MongoDB');
  });
  mongoose.connection.on('reconnected', () => {
    console.log('[database] reconnected to MongoDB');
  });
  mongoose.connection.on('error', (error: unknown) => {
    console.error(`[database] connection error: ${describeError(error)}`);
  });
}

/**
 * Connects to MongoDB once and returns the cached connection on later calls.
 * Throws if MONGODB_URI is missing or the initial connection fails; a failed
 * attempt is not cached, so the caller may retry.
 */
export async function connectToDatabase(): Promise<Mongoose> {
  if (connectionPromise) {
    return connectionPromise;
  }

  const uri = getMongoUri();
  registerConnectionListeners();

  connectionPromise = mongoose.connect(uri, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
  });

  try {
    return await connectionPromise;
  } catch (error) {
    connectionPromise = null;
    // The original error is kept as `cause` for debugging; only the redacted message is logged.
    throw new Error(`Failed to connect to MongoDB: ${describeError(error)}`, { cause: error });
  }
}

/** Closes the cached connection, for example on server shutdown. */
export async function disconnectFromDatabase(): Promise<void> {
  if (!connectionPromise) {
    return;
  }
  connectionPromise = null;
  await mongoose.disconnect();
}
