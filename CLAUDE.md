# Doc Convention

Whenever a new file is created in `/docs`, add it to the **Project Docs** section below with one line explaining what it covers and when Claude should read it.

# Live Docs (Context7)

Before writing or modifying code that uses external libraries or frameworks, Claude must retrieve and consult the current official documentation through Context7 MCP.

This requirement applies to Express, Mongoose, React, Stripe and other libraries used in the Kicks project.

Claude must:

- Retrieve current documentation through Context7 before relying on API signatures, configuration options or version-specific behaviour.
- Never rely solely on training data for library APIs, configuration or version-specific implementation details.
- Use the documentation relevant to the versions installed in the project.
- If Context7 has no documentation entry for a required library, explicitly tell the user before proceeding. Do not silently assume or invent API details.

# Project Docs

- `docs/architecture.md` — Describes the Kicks monorepo architecture, responsibilities of the client, server and shared folder, directory organisation, and naming conventions. Read this before making architectural decisions or creating files that affect project structure.
- `docs/database.md` — Describes the MongoDB/Mongoose setup, the cached connection, the User, Product, Cart and Order models, schema conventions (strict mode, timestamps, indexes), and customer/admin data-access rules. Read this before creating or changing models, schemas, database queries, or any code that reads or writes user, cart or order data.
- `docs/ui.md` — Describes the UI design direction (shadcn/ui, Tailwind, Shopify-inspired), the required `frontend-design` skill, component conventions, storefront and admin layout patterns, and design tokens (currently TBD). Read this before building or editing any frontend UI, component or page.
- `docs/auth.md` — Describes JWT authentication, bcrypt password hashing, the `customer` and `admin` roles, server-side route protection, and client-side role handling for UI visibility. Read this before working on login, signup, tokens, auth middleware, protected routes, or any admin-only feature.
- `docs/api.md` — Describes the REST API conventions (`/api` routes, plural resource names, HTTP verbs and status codes), the standard `success`/`data`/`error` response format, thin controllers delegating to services, and public, customer and admin route access. Read this before creating or changing any API route, controller, service, or client code that calls the API.
- `docs/coding-standards.md` — Describes the TypeScript, formatting and linting, import order, function, async/await, error handling, type safety and shared-type rules for all code. Read this before writing or editing any code in the client, server or shared folders.
- `docs/errors-and-validation.md` — Describes Zod request validation at the route boundary with shared schemas in `/shared`, typed `400` validation errors for inline form display, the single Express error-handling middleware, and rules against exposing raw errors or stack traces. Read this before writing validation, schemas, forms, error handling, or any route or controller that accepts input.
- `docs/payments.md` — Describes the Stripe (PaymentIntent, Stripe Elements, verified webhook) and Cash on Delivery payment flows, the fixed order status values, separate payment and order status fields, and webhook signature security. Read this before working on checkout, payments, Stripe integration, webhooks, or order and payment status changes.
- `docs/admin.md` — Describes the admin area: `admin` role gating on server and client, product and size-stock management, order management and COD payment marking, basic store statistics, admin data-security rules, and the `/admin` client route group. Read this before building or changing any admin page, admin API route, or admin-only feature.
- `docs/security.md` — Describes the security requirements: secrets in environment variables (`.env` ignored, `.env.example` committed), restricted CORS, bcrypt passwords, rate limiting on auth and checkout routes, Helmet headers, JWT secret handling, Stripe webhook signature verification, and escaping user-generated content. Read this before handling secrets or environment variables, configuring server middleware, or working on auth, checkout, webhooks, or rendering user input.
- `docs/git-conventions.md` — Describes the Git conventions: Conventional Commits with the allowed types, `type/feature-name` branch naming, one branch per feature with no direct work on `main`, and pull requests that require human review before merging. Read this before creating branches, writing commit messages, committing, pushing, or opening or merging pull requests.
- `docs/testing.md` — Describes the testing conventions: Jest with `ts-jest` for unit tests (`*.test.ts`, next to the code), Playwright Test for E2E (`*.spec.ts`, root `playwright.config.ts`, driven by the `run-qa-suite` skill, run in CI), a separate test database, and independent tests. Read this before writing, running or configuring any unit or end-to-end tests.
