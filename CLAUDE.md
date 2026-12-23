# Doc Convention

Whenever a new file is created in `/docs`, add it to the **Project Docs** section below with one line explaining what it covers and when Claude should read it.

# Live Docs (Context7)

Before writing or modifying code that uses external libraries or frameworks, Claude must retrieve and consult the current official documentation through Context7 MCP.

This requirement applies to Express, Mongoose, React, Flutterwave and other libraries used in the Kicks project.

Claude must:

- Retrieve current documentation through Context7 before relying on API signatures, configuration options or version-specific behaviour.
- Never rely solely on training data for library APIs, configuration or version-specific implementation details.
- Use the documentation relevant to the versions installed in the project.
- If Context7 has no documentation entry for a required library, explicitly tell the user before proceeding. Do not silently assume or invent API details.

# Frontend Design

These rules apply to every frontend change, however small. Do not bypass them.

- **Mandatory skill:** whenever building, modifying or editing any frontend UI, invoke the `frontend-design` skill before writing code, and read `docs/ui.md`.
- **Single source of truth:** `docs/ui.md` defines Kicks' visual identity and design system. All pages, features and components must use its approved design tokens and conventions (colours, typography, spacing, border radius, shadows, buttons and other visual conventions). The storefront and admin must share a recognisable Kicks identity, while each layout suits its purpose.
- **Global aesthetic changes:** when the user requests or approves an aesthetic adjustment, first identify every existing page, component and feature it affects, then apply it consistently across all of them, not only the page being worked on. Change shared design tokens and reusable components instead of adding isolated styling overrides. Avoid duplication and inconsistent decisions, and do not redesign unrelated sections without a reason.
- **Responsive design:** all frontend work must stay responsive and polished on desktop, tablet and mobile. Check that shared components and design adjustments work at every supported screen size.
- **Design documentation:** keep `docs/ui.md` updated whenever an approved global design decision changes. Before introducing a new font, colour, spacing value or other major design convention, check the existing design system and get the user's approval.

# Project Docs

- `docs/architecture.md` — Describes the Kicks monorepo architecture, responsibilities of the client, server and shared folder, directory organisation, and naming conventions. Read this before making architectural decisions or creating files that affect project structure.
- `docs/database.md` — Describes the MongoDB/Mongoose setup, the cached connection, the User, Product, Cart and Order models, schema conventions (strict mode, timestamps, indexes), and customer/admin data-access rules. Read this before creating or changing models, schemas, database queries, or any code that reads or writes user, cart or order data.
- `docs/ui.md` — The single source of truth for Kicks' visual identity: the required `frontend-design` skill, UI design direction (shadcn/ui, Tailwind, Shopify-inspired), visual consistency and global aesthetic-change rules, responsive requirements, component conventions, storefront and admin layout patterns, approved design tokens (colour, typography, layout) and imagery rules. Read this before building, modifying or editing any frontend UI, component or page.
- `docs/auth.md` — Describes JWT authentication, bcrypt password hashing, the `customer` and `admin` roles, server-side route protection, and client-side role handling for UI visibility. Read this before working on login, signup, tokens, auth middleware, protected routes, or any admin-only feature.
- `docs/api.md` — Describes the REST API conventions (`/api` routes, plural resource names, HTTP verbs and status codes), the standard `success`/`data`/`error` response format, thin controllers delegating to services, and public, customer and admin route access. Read this before creating or changing any API route, controller, service, or client code that calls the API.
- `docs/coding-standards.md` — Describes the TypeScript, formatting and linting, import order, function, async/await, error handling, type safety and shared-type rules for all code. Read this before writing or editing any code in the client, server or shared folders.
- `docs/errors-and-validation.md` — Describes Zod request validation at the route boundary with shared schemas in `/shared`, typed `400` validation errors for inline form display, the single Express error-handling middleware, and rules against exposing raw errors or stack traces. Read this before writing validation, schemas, forms, error handling, or any route or controller that accepts input.
- `docs/payments.md` — Describes the Flutterwave (hosted checkout, server-side verification, `verif-hash` webhook) and Cash on Delivery payment flows, the unverified naira amount-unit assumption, the fixed order status values, separate payment and order status fields, payment statuses, the fulfilment rule, stock reservation and release, and the late-payment manual refund process. Read this before working on checkout, payments, Flutterwave integration, webhooks, or order and payment status changes.
- `docs/admin.md` — Describes the admin area: `admin` role gating on server and client, product and size-stock management, order management and COD payment marking, basic store statistics, admin data-security rules, and the `/admin` client route group. Read this before building or changing any admin page, admin API route, or admin-only feature.
- `docs/security.md` — Describes the security requirements: secrets in environment variables (`.env` ignored, `.env.example` committed), restricted CORS, bcrypt passwords, rate limiting on auth and checkout routes, Helmet headers, JWT secret handling, Flutterwave webhook `verif-hash` verification, and escaping user-generated content. Read this before handling secrets or environment variables, configuring server middleware, or working on auth, checkout, webhooks, or rendering user input.
- `docs/git-conventions.md` — Describes the Git conventions: Conventional Commits with the allowed types, `type/feature-name` branch naming, one branch per feature with no direct work on `main`, and pull requests that require human review before merging. Read this before creating branches, writing commit messages, committing, pushing, or opening or merging pull requests.
- `docs/testing.md` — Describes the testing conventions: Jest with `ts-jest` for unit tests (`*.test.ts`, next to the code), the root `jest.config.js` with one project per workspace, Jest ESM rules (`@jest/globals`, `jest.unstable_mockModule()` with dynamic `await import()`, never `jest.mock()`), the `npm test` commands for all tests or one workspace, Playwright Test for E2E (`*.spec.ts` in `e2e/<feature>/`, root `playwright.config.ts`, driven by the `run-qa-suite` skill, run in CI), the Playwright and Chromium setup, the Docker `kicks-test` database and its safety checks, `server/.env.test` variables (including the test-only `AUTH_RATE_LIMIT_MAX`), the `test:db:up` / `test:e2e` / `test:db:down` commands and test-data cleanup, and independent tests. Read this before writing, running or configuring any unit or end-to-end tests.
- `docs/deployment.md` — Describes the intended (not yet implemented) Heroku deployment: one Express app serving the `/api` REST API and the built React + Vite client, the build and start process, the planned `Procfile` and `app.json`, the long-lived production Eco-dyno app and per-PR Review Apps in a Heroku Pipeline, separate MongoDB Atlas databases through `MONGODB_URI`, Heroku Config Vars and secret handling, the CI-gated deploy from `main`, Flutterwave and Cloudinary behaviour per environment, seeding and first-admin promotion, logs and rollback, and the known gaps to close before the first deploy. Read this before working on deployment, hosting, the `Procfile` or `app.json`, production configuration or environment variables, static client serving, or CI/CD.
