// Playwright Test configuration for the Kicks E2E suite (docs/testing.md).
// Specs are `e2e/**/*.spec.ts` and are driven by the `run-qa-suite` skill.
// Both servers are started fresh with the isolated test environment and never reused,
// so a running dev server (and its development database) can never be hit by the tests.
import { defineConfig, devices } from '@playwright/test';

import { loadTestEnv } from './e2e/support/test-env.ts';

// Throws before anything starts unless server/.env.test targets the local kicks-test database.
const testEnv = loadTestEnv();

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
    },
  ],
  webServer: [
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
