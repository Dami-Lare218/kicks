import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

/**
 * Loads `server/.env.test` and refuses to continue unless it describes an
 * isolated, local test database (docs/testing.md). Used by playwright.config.ts
 * and the E2E helpers, so no test can ever reach the dev or production database.
 */

const TEST_ENV_PATH = fileURLToPath(new URL('../../server/.env.test', import.meta.url));
const DEV_ENV_PATH = fileURLToPath(new URL('../../server/.env', import.meta.url));

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const TEST_DATABASE_NAME = 'kicks-test';
const MIN_SECRET_LENGTH = 32;

/** The local mock Flutterwave server the E2E suite starts (e2e/support/flutterwave-mock.ts). */
export const FLUTTERWAVE_MOCK_PORT = 5199;
export const FLUTTERWAVE_MOCK_URL = `http://localhost:${FLUTTERWAVE_MOCK_PORT}`;

/**
 * Flutterwave and checkout settings for the test API, forced by the suite. They
 * override anything in server/.env.test, so the API always talks to the local
 * mock with dummy Test Mode values and can never reach the real Flutterwave.
 * None of these is a real credential.
 */
export const FORCED_CHECKOUT_VARS: Readonly<Record<string, string>> = {
  FLW_SECRET_KEY: 'FLWSECK_TEST-e2e-dummy',
  FLW_WEBHOOK_SECRET_HASH: 'e2e-webhook-secret-hash',
  FLW_API_BASE_URL: `${FLUTTERWAVE_MOCK_URL}/v3`,
  CHECKOUT_PAYMENT_WINDOW_MINUTES: '1',
  RESERVATION_SWEEP_INTERVAL_SECONDS: '2',
  CHECKOUT_RATE_LIMIT_MAX: '1000',
};

/**
 * Cloudinary settings for the test API, forced by the suite. A dummy cloud name
 * (so product photo URLs in that cloud can be saved) and empty keys: upload is
 * always "not configured" (503) in E2E, so no test can reach Cloudinary or use
 * its storage, whatever server/.env.test contains.
 */
export const FORCED_UPLOAD_VARS: Readonly<Record<string, string>> = {
  CLOUDINARY_CLOUD_NAME: 'kicks-e2e',
  CLOUDINARY_API_KEY: '',
  CLOUDINARY_API_SECRET: '',
  CLOUDINARY_FOLDER: 'kicks/products',
  UPLOAD_RATE_LIMIT_MAX: '1000',
};

export interface TestEnv {
  /** Every variable from server/.env.test plus the forced variables, passed to the API server. */
  vars: Record<string, string>;
  /** The dummy hash the tests send as a webhook's `verif-hash`. */
  webhookSecretHash: string;
  mongoUri: string;
  jwtSecret: string;
  apiPort: number;
}

interface DatabaseTarget {
  host: string;
  name: string;
}

function readEnvFile(path: string): Record<string, string> {
  const parsed = parseEnv(readFileSync(path, 'utf8'));
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (value !== undefined) {
      vars[key] = value;
    }
  }
  return vars;
}

/** Host and database name of a MongoDB URI, or null if it cannot be parsed safely. */
function parseDatabaseTarget(uri: string): DatabaseTarget | null {
  try {
    const url = new URL(uri);
    return { host: url.hostname.toLowerCase(), name: url.pathname.replace(/^\//, '') };
  } catch {
    return null;
  }
}

function fail(reason: string): never {
  throw new Error(`[e2e] Unsafe or missing test configuration: ${reason}. See docs/testing.md.`);
}

/** Parses and verifies server/.env.test. Throws, without printing secrets, if any check fails. */
export function loadTestEnv(): TestEnv {
  if (!existsSync(TEST_ENV_PATH)) {
    fail('server/.env.test does not exist (copy server/.env.test.example)');
  }
  const vars = readEnvFile(TEST_ENV_PATH);

  if (vars.NODE_ENV !== 'test') {
    fail('NODE_ENV must be "test"');
  }

  const mongoUri = vars.MONGODB_URI ?? '';
  const target = parseDatabaseTarget(mongoUri);
  if (!target || !mongoUri.startsWith('mongodb://')) {
    fail('MONGODB_URI must be a plain mongodb:// URI to the local test container');
  }
  if (!LOCAL_HOSTS.has(target.host)) {
    fail('MONGODB_URI must point at localhost (the Docker test database), never a remote cluster');
  }
  if (target.name !== TEST_DATABASE_NAME) {
    fail(`MONGODB_URI must use the "${TEST_DATABASE_NAME}" database`);
  }

  if (existsSync(DEV_ENV_PATH)) {
    const devTarget = parseDatabaseTarget(readEnvFile(DEV_ENV_PATH).MONGODB_URI ?? '');
    if (devTarget && devTarget.host === target.host && devTarget.name === target.name) {
      fail('the test database is the same as the development database in server/.env');
    }
  }

  const jwtSecret = vars.JWT_SECRET ?? '';
  if (jwtSecret.length < MIN_SECRET_LENGTH) {
    fail(`JWT_SECRET must be a test-only secret of at least ${MIN_SECRET_LENGTH} characters`);
  }

  const apiPort = Number(vars.PORT);
  if (!Number.isInteger(apiPort) || apiPort === 5000) {
    fail('PORT must be set and differ from the dev server port 5000');
  }

  const allVars = { ...vars, ...FORCED_CHECKOUT_VARS, ...FORCED_UPLOAD_VARS };
  assertMockFlutterwave(allVars);
  if (allVars.CLOUDINARY_API_KEY || allVars.CLOUDINARY_API_SECRET) {
    fail('Cloudinary keys must be empty in the test environment');
  }

  return {
    vars: allVars,
    webhookSecretHash: allVars.FLW_WEBHOOK_SECRET_HASH ?? '',
    mongoUri,
    jwtSecret,
    apiPort,
  };
}

/**
 * Refuses any configuration that could reach the real Flutterwave: the API URL
 * must be the local mock, and the key must be a dummy Test Mode key.
 */
function assertMockFlutterwave(vars: Record<string, string>): void {
  let apiUrl: URL;
  try {
    apiUrl = new URL(vars.FLW_API_BASE_URL ?? '');
  } catch {
    fail('FLW_API_BASE_URL must be the local mock Flutterwave URL');
  }
  if (!LOCAL_HOSTS.has(apiUrl.hostname) || apiUrl.port !== String(FLUTTERWAVE_MOCK_PORT)) {
    fail(`FLW_API_BASE_URL must point at the local mock on port ${FLUTTERWAVE_MOCK_PORT}`);
  }
  if (!(vars.FLW_SECRET_KEY ?? '').includes('_TEST')) {
    fail('FLW_SECRET_KEY must be a dummy Test Mode key');
  }
}
