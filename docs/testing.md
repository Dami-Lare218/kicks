# Testing

## Unit Tests

- Use Jest for testing pure functions, services and Zod schemas.
- Unit test files must use the `*.test.ts` naming convention.
- Place unit test files next to the files they test.
- Use `ts-jest` to run TypeScript unit tests.

## Unit Test Configuration

- Jest and `ts-jest` are installed as root dev dependencies, with `@jest/globals` for the test APIs.
- The single Jest configuration is `jest.config.js` at the project root.
- It defines one Jest project per workspace: `shared`, `server` and `client`.
- Each project:
  - Matches `src/**/*.test.ts` inside its workspace.
  - Compiles TypeScript with `ts-jest` using that workspace's own tsconfig (`client` uses `tsconfig.app.json`).
  - Runs in the Node test environment.
  - Resets mocks between tests (`clearMocks`, `restoreMocks`).
  - Maps relative `.js` import specifiers to their `.ts` source, `@kicks/shared` to `shared/src`, and, in `client`, `@/` to `client/src`.
- Unit test files are excluded from the `server` and `shared` production builds, but are still type-checked by `npm run typecheck`.

## Jest ESM

- Every workspace is native ESM, so `ts-jest` compiles to ESM and Jest runs with Node's `--experimental-vm-modules` flag. The `npm test` script sets this flag.
- Import test APIs (`describe`, `it`, `expect`, `jest`, hooks) from `@jest/globals`. There are no global Jest types.
- Do not use `jest.mock()` to mock modules. It is not hoisted in ESM and does not take effect.
- Mock modules with `jest.unstable_mockModule()`, then load the mocked module and the module under test with a dynamic `await import()` after the mock is registered.
- Register each module mock once, at the top of the test file, and change its behaviour per test through the mock functions.

## Running Unit Tests

Run these commands from the project root:

- All unit tests: `npm test`
- One workspace: `npm test -- --selectProjects server` (or `shared`, `client`)
- One test file: `npm test -- server/src/services/auth-service.test.ts`
- Watch mode while developing: `npm test -- --watch`

## End-to-End Tests

- Use Playwright Test for end-to-end testing.
- The E2E suite is driven by the `run-qa-suite` skill.
- Playwright specification files must use the `*.spec.ts` naming convention.
- Place `playwright.config.ts` at the project root.
- The E2E suite must run in CI.

## End-to-End Setup

- `@playwright/test` is a root dev dependency. After `npm install`, install the browser once with `npx playwright install chromium`.
- `playwright.config.ts` (root) runs `e2e/**/*.spec.ts` in Chromium with no retries and the `list` reporter. Each feature has its own folder, for example `e2e/auth/`, with one spec per QA scenario from `plans/<branch>.md` and a helpers file. Shared E2E support code lives in `e2e/support/`.
- The config starts two fresh servers and never reuses a running one (`reuseExistingServer: false`):
  - **API (test):** `npm run start:test --workspace=@kicks/server` on port `5100`, with every variable from `server/.env.test`.
  - **Client (test):** Vite on port `5174`, with `DEV_API_PROXY_TARGET` pointing `/api` at the test API.
- The tests never use the dev servers (`5000` and `5173`). The dev API can keep running, but **stop the dev client (`npm run dev`) before running E2E**: Vite allows only one dev server per project, so the test client won't start while the dev client is running.
- E2E files are type-checked through the root `tsconfig.json` as part of `npm run typecheck`.

## Test Database

- E2E tests must run against a separate test database.
- Never run E2E tests against the development or production database.
- The test database is `kicks-test` in a local MongoDB container defined in `docker-compose.test.yml`, bound to `127.0.0.1:27018`. It needs Docker Desktop to be running.
- The container stores its data in memory (`tmpfs`), so stopping it deletes every test record.
- `e2e/support/test-env.ts` verifies `server/.env.test` before any server starts and refuses to run unless:
  - `NODE_ENV` is `test`;
  - `MONGODB_URI` is a local `mongodb://` URI for the `kicks-test` database, and not the database in `server/.env`;
  - `JWT_SECRET` has at least 32 characters;
  - `PORT` is set and is not `5000`.
- If the test database is not running, the test API exits at startup (`startup aborted`). It never falls back to another database.

## Test Environment Variables

`server/.env.test` is gitignored. Create it from the committed `server/.env.test.example`, and never reuse values from `server/.env`.

| Variable              | Test value                                | Purpose                                                       |
| --------------------- | ----------------------------------------- | ------------------------------------------------------------- |
| `NODE_ENV`            | `test`                                    | Marks the isolated test environment.                          |
| `PORT`                | `5100`                                    | Test API port, separate from the dev server.                  |
| `CLIENT_URL`          | `http://localhost:5174`                   | Test client origin.                                           |
| `MONGODB_URI`         | `mongodb://127.0.0.1:27018/kicks-test`    | The Docker test database only.                                |
| `JWT_SECRET`          | A generated, test-only secret (32+ chars) | Never a dev or production secret.                             |
| `JWT_EXPIRES_IN`      | `1d`                                      | Token lifetime.                                               |
| `AUTH_RATE_LIMIT_MAX` | `1000`                                    | Signup/login attempts per IP per 15 minutes (see note below). |

`AUTH_RATE_LIMIT_MAX` is read by `server/src/middleware/auth-rate-limit.ts`. The default is **10 attempts per 15 minutes**. The override is honoured **only when `NODE_ENV=test`**, where every E2E request comes from one IP. In every other environment it is ignored and the default applies. The rate limiter itself is never disabled.

## Running End-to-End Tests

Run these commands from the project root:

1. Start the test database: `npm run test:db:up` (waits until MongoDB is healthy).
2. Run the suite: `npm run test:e2e`. To run one feature: `npm run test:e2e -- e2e/auth`.
3. Stop the database and wipe all test data: `npm run test:db:down`.

- Every test creates its own data (unique `qa-<uuid>@example.test` emails), so a run never depends on what is already in the database.
- Catalogue data is the exception. The Playwright `globalSetup` (`e2e/support/seed-products.ts`) clears the `kicks-test` `products` collection and inserts fixed fixtures before every run:
  - Running, Lifestyle and Basketball products, including sold-out sizes and one fully sold-out product;
  - descriptions, a low-stock product (Tempo Racer, 3 pairs per size) and one product with a second gallery photo (Stride Runner 2);
  - no Training products, so the empty state can be tested.

  Product specs only read these fixtures. The setup connects only through `loadTestEnv()`.

- To start from an empty database, run `npm run test:db:down` and then `npm run test:db:up`. Never clean up by connecting to any database other than `kicks-test`.

## Cart End-to-End Tests

The cart specs live in `e2e/cart/`, with shared helpers in `e2e/cart/cart-helpers.ts`. Each spec covers one QA scenario:

| Spec                                       | Scenario | Purpose                                                                                                                                         |
| ------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `add-and-persist.spec.ts`                  | QA-1     | Adding from the product page merges a repeated size into one line, and the saved cart survives a reload, logout, login and a new browser.       |
| `update-remove-empty.spec.ts`              | QA-2     | Changing quantities in the drawer updates the line totals and subtotal; removing every line shows the empty cart and hides the badge.           |
| `stock-limit.spec.ts`                      | QA-3     | "+" stops at the stock, the API refuses more with `409`, and no stock count is ever shown.                                                      |
| `auth-and-ownership.spec.ts`               | QA-4     | No cart icon when signed out, `401` without a valid token, and one customer can never see or change another customer's cart.                    |
| `validation.spec.ts`                       | QA-5     | Invalid payloads return `400` with `fieldErrors`; an unknown product returns `404`.                                                             |
| `unavailable-loading-error-mobile.spec.ts` | QA-6     | Deleted, sold-out and over-stock lines are flagged and left out of the subtotal; the loading and error states; the drawer at 375px by keyboard. |
| `line-and-cart-limits.spec.ts`             | QA-7     | A line holds at most 10 pairs and a cart at most 20 lines.                                                                                      |
| `concurrent-changes.spec.ts`               | QA-8     | Parallel adds, including first adds for a customer with no cart, never duplicate a line or lose an update; the loser gets `409`.                |

`e2e/product-detail/signed-in-add-to-cart.spec.ts` also checks the product page's add to cart.

- **Customers:** every cart test signs up its own unique customer, so carts never collide and no cart cleanup is needed between tests.
- **Temporary products:** some scenarios need products the fixtures can't provide (a product that is then deleted, a size whose stock changes, a size with more than 10 pairs). These tests insert their own temporary product (`qa-temp-<uuid>` slug) through `insertTempProduct()` in `cart-helpers.ts`, and change it with `setTempProductVariants()`.
  - The helpers connect only through `loadTestEnv()`, so they reach only the verified `kicks-test` database. They never connect to the development or production database.
  - Each test deletes its temporary products with `deleteTempProduct()` in a `finally` block, so they are removed even when the test fails. The shared catalogue fixtures are never changed, so catalogue counts are unaffected.
- **Running only the cart tests:** start the database with `npm run test:db:up`, run `npm run test:e2e -- e2e/cart`, then `npm run test:db:down` to wipe every cart, user and leftover record. Stop the dev client first, as for the full suite. Never use the development seed script (`seed:products`) for E2E data.

## Continuous Integration

GitHub Actions runs `.github/workflows/ci.yml` on every pull request targeting `main` and on every push to `main`. It uses the Node.js version in `.nvmrc`, installs dependencies with `npm ci` and has two jobs:

1. **Check, build and unit tests:** `npm run check`, `npm run build`, then `npm test`.
2. **E2E (Playwright, kicks-test):** runs only after the first job passes.
   - Installs Chromium with `npx playwright install --with-deps chromium`.
   - Creates `server/.env.test` from `server/.env.test.example` with a random, masked `JWT_SECRET` generated for that run. No repository secrets are used.
   - Starts the `kicks-test` container with `npm run test:db:up` and runs `npm run test:e2e -- --reporter=list,html`. The `test-env.ts` safety checks and `reuseExistingServer: false` apply exactly as they do locally.
   - Uploads the HTML report as the `playwright-report` artifact, and on failure uploads `test-results/` (traces, screenshots) as `playwright-test-results`. Both are kept for 14 days.
   - Always stops the container with `npm run test:db:down`.

The workflow has read-only repository permissions, and it never connects to a development or production database.

## Test Independence

- Every test must be independent.
- Tests must not share state.
- Tests must not depend on execution order.
