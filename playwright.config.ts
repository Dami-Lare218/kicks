// Playwright Test configuration for the Kicks E2E suite (docs/testing.md).
// Specs are `e2e/**/*.spec.ts` and are driven by the `run-qa-suite` skill.
// Both servers are started fresh with the isolated test environment and never reused,
// so a running dev server (and its development database) can never be hit by the tests.
import { defineConfig, devices } from '@playwright/test';

import { FLUTTERWAVE_MOCK_URL, loadTestEnv } from './e2e/support/test-env.ts';

// Throws before anything starts unless server/.env.test targets the local kicks-test database.
// testEnv.vars also forces the dummy Flutterwave settings that point at the local mock.
const testEnv = loadTestEnv();
/**
 * The checkout rate-limit spec exhausts the per-IP checkout limit, which every
 * test shares (all requests come from one IP). It runs in its own project,
 * after every other test, so it can never block them.
 */
const RATE_LIMIT_SPEC = /checkout[\\/]checkout-rate-limit\.spec\.ts$/;

const CLIENT_PORT = 5174;
const CLIENT_URL = `http://localhost:${CLIENT_PORT}`;
const API_URL = `http://localhost:${testEnv.apiPort}`;
const SERVER_START_TIMEOUT_MS = 120_000;

/** The current shell environment without unset entries, as `webServer.env` requires. */
function inheritedEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) {
      env[key] = value;
    }
  }
  return env;
}

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.ts',
  // Loads catalogue fixtures into kicks-test (only) before the suite runs.
  globalSetup: './e2e/support/seed-products.ts',
  fullyParallel: true,
  // One worker: the test API, Vite and bcrypt (cost 12) share the machine, and parallel
  // workers starved each other enough to push a login test past its timeout.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: 'list',
  use: {
    baseURL: CLIENT_URL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: RATE_LIMIT_SPEC,
    },
    {
      name: 'checkout-rate-limit',
      use: { ...devices['Desktop Chrome'] },
      testMatch: RATE_LIMIT_SPEC,
      dependencies: ['chromium'],
    },
  ],
  webServer: [
    {
      name: 'Flutterwave (mock)',
      command: 'npx tsx e2e/support/flutterwave-mock.ts',
      url: `${FLUTTERWAVE_MOCK_URL}/__control/health`,
      reuseExistingServer: false,
      timeout: SERVER_START_TIMEOUT_MS,
    },
    {
      name: 'API (test)',
      command: 'npm run start:test --workspace=@kicks/server',
      // Test variables override anything inherited from the shell, such as a dev MONGODB_URI.
      env: { ...inheritedEnv(), ...testEnv.vars },
      url: `${API_URL}/api/users/me`,
      reuseExistingServer: false,
      timeout: SERVER_START_TIMEOUT_MS,
      stdout: 'pipe',
    },
    {
      name: 'Client (test)',
      command: `npm run dev --workspace=@kicks/client -- --port ${CLIENT_PORT} --strictPort`,
      // The Vite proxy forwards /api to the test API instead of the dev server.
      env: { ...inheritedEnv(), DEV_API_PROXY_TARGET: API_URL },
      url: CLIENT_URL,
      reuseExistingServer: false,
      timeout: SERVER_START_TIMEOUT_MS,
    },
  ],
});
