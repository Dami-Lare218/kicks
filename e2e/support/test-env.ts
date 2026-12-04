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

export interface TestEnv {
  /** Every variable from server/.env.test, passed to the API server as-is. */
  vars: Record<string, string>;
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

  return { vars, mongoUri, jwtSecret, apiPort };
}
