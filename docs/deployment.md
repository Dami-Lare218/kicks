# Deployment

This document describes the **intended** Heroku deployment for Kicks. Kicks is **not deployed yet**: no Heroku app, Pipeline or Review App exists, and the repository has no `Procfile` or `app.json`. Each section says what is already implemented in the code and what is still planned.

## Status: Implemented vs Planned

| Area                                                      | Status                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------ |
| Root build of `shared`, `server` and `client`             | Implemented (`npm run build`)                                |
| Production start command                                  | Implemented (`npm start`)                                    |
| Port from `PORT`, graceful `SIGTERM` shutdown             | Implemented (`server/src/index.ts`)                          |
| Configuration only from environment variables             | Implemented                                                  |
| MongoDB connection from `MONGODB_URI`                     | Implemented (`server/src/config/database.ts`)                |
| Client calls the API on the same origin (`/api`)          | Implemented (`client/src/lib/api-client.ts`)                 |
| CI on every PR targeting `main` and every push to `main`  | Implemented (`.github/workflows/ci.yml`)                     |
| Express serving the built client and an SPA fallback      | **Planned**: `server/src/app.ts` only mounts `/api` today    |
| `trust proxy` for Heroku's router                         | **Planned**                                                  |
| Helmet security headers (`docs/security.md`)              | **Planned**: Helmet is not installed                         |
| `Procfile` and `app.json`                                 | **Planned**: neither file exists                             |
| Node.js version pinned for Heroku                         | **Planned**: `engines.node` is `>=22.12.0`, `.nvmrc` is `24` |
| Heroku Pipeline, production app, Review Apps, Config Vars | **Planned**: configured in Heroku, not in this repository    |
| MongoDB Atlas production and preview databases            | **Planned**                                                  |

See [Known Gaps and Follow-up Tasks](#known-gaps-and-follow-up-tasks) for the work needed before the first deploy.

## Overview (planned)

- Kicks deploys to **Heroku** as **one application**: a single Express process serves both the REST API under `/api` and the built React + Vite client.
- MongoDB runs on **MongoDB Atlas**. Each environment has its own database, selected only through `MONGODB_URI`.
- A **Heroku Pipeline** links two kinds of app:
  - **Production**: one long-lived app on an **Eco dyno**, deployed automatically when changes are merged into `main`.
  - **Review Apps**: one temporary app per pull request, with its own URL, destroyed automatically when the PR is merged or closed.
- Secrets live in **Heroku Config Vars**, never in Git.
- CI must pass before any deploy.

## Runtime Architecture

### Request Flow (planned)

```
Browser ──HTTPS──▶ Heroku router ──▶ web dyno: Express (server/dist/index.js)
                                      ├── /api/*         → REST API (apiRouter)
                                      ├── static files   → client/dist (JS, CSS, /images/...)
                                      └── other GET      → client/dist/index.html (SPA fallback)
```

- `/api` routes, including the API's own `404` (`apiNotFound`), must keep priority over static files and the fallback, so an unknown `/api/...` path still returns the standard JSON error and never `index.html`.
- The SPA fallback is needed because React Router owns client paths such as `/checkout/confirmation/:orderId` and `/admin/...`. A browser refresh on those paths reaches the server and must return `index.html`.
- Local product photos use `/images/...` paths from `client/public/images`. Vite copies them into `client/dist/images`, so static serving must cover them.
- The client already calls `fetch('/api…')` on its own origin, so it needs no API URL at build time and no CORS for normal use. `VITE_API_BASE_URL` in `client/.env.example` is not read by any client code.

### Behind Heroku's Router (planned)

Heroku's router sits in front of the dyno. Express must be configured to trust it (`trust proxy`), otherwise `req.ip` is the router's address and the per-IP rate limits for auth, checkout and photo upload (`docs/security.md`) would group all users together. The exact setting must be confirmed against current Express, `express-rate-limit` and Heroku documentation when it is implemented.

### One Web Process

- The app runs as a single `web` process type. There is no separate worker.
- The reservation sweeper (`server/src/services/reservation-sweeper.ts`) runs inside the web process. On startup the server first recovers expired or unfinished reservations, then sweeps every `RESERVATION_SWEEP_INTERVAL_SECONDS` (default `60`).
- Eco dynos sleep after a period without traffic. While asleep, the sweeper does not run. Expired stock holds are released when the dyno wakes and the startup recovery runs. The first request after sleep is slow.
- On `SIGTERM`, which Heroku sends on restart and deploy, the server stops accepting connections, stops the sweeper and disconnects from MongoDB (implemented).

### Startup Checks (implemented)

The server exits with `startup aborted` before listening if:

- `JWT_SECRET` is missing or shorter than 32 characters;
- `FLW_SECRET_KEY`, `FLW_WEBHOOK_SECRET_HASH` or `CLIENT_URL` is missing, a URL value is invalid, or a live Flutterwave key is used outside `NODE_ENV=production`;
- a Cloudinary value is malformed;
- `MONGODB_URI` is missing or the first connection fails (5-second server selection timeout).

A failed release therefore shows up as a crashed dyno with the reason in the logs. Error messages name variables, never their values, and connection strings are redacted.

## Build and Start

### Build (implemented)

The root `npm run build` builds the workspaces in dependency order:

1. `shared`: `tsc` into `shared/dist`.
2. `server`: `tsc -p tsconfig.build.json` into `server/dist` (test files excluded).
3. `client`: `tsc -b && vite build` into `client/dist`.

`shared` must be built for production: at runtime `@kicks/shared` resolves to `shared/dist/index.js`. The `@kicks/source` condition that points to TypeScript source is used only by `tsx` in development and tests.

### On Heroku (planned)

- The Heroku Node.js buildpack is expected to install all dependencies (including devDependencies), run the root `build` script, then prune devDependencies. TypeScript, Vite and Tailwind are devDependencies, so they are available for the build but not at runtime. **Confirm this behaviour and any npm workspace handling against current Heroku Node.js buildpack documentation.**
- Pin the Node.js major version in the root `package.json` `engines.node` to match `.nvmrc` (`24`), so Heroku and CI use the same version. Today `>=22.12.0` would let Heroku choose a different version.
- `package-lock.json` is committed and must stay in sync, because CI and Heroku install from it.

### Start (implemented)

- Root `npm start` runs `node --env-file-if-exists=.env dist/index.js` in the server workspace.
- On Heroku there is no `.env` file, so the flag does nothing and configuration comes from Config Vars.
- The server listens on `process.env.PORT` (default `5000` for local use). Heroku sets `PORT`; never set it by hand.

## Procfile and app.json (planned)

Neither file exists yet. Their exact syntax must be written from current Heroku documentation when they are created. This section lists only what they must express.

### Procfile

- At the repository root.
- One `web` process type that runs the production start command (`npm start`).
- No other process types are needed.

### app.json

At the repository root. It describes the app for Review Apps and must cover:

- the app's name and description;
- the Node.js buildpack;
- the Config Vars a Review App needs, marking which are required, which are generated, and which are inherited from the Pipeline's Review App settings (see [Config Vars](#config-vars-and-secrets-planned));
- how a Review App gets its own `CLIENT_URL`, because each Review App has a different URL (see [Flutterwave](#flutterwave));
- the dyno formation: one `web` dyno;
- no add-ons: MongoDB is on Atlas, not a Heroku add-on;
- any post-deploy step, if one is introduced for preview data (see [Seeding](#database-seeding-and-the-first-administrator)).

`app.json` must never contain secret values. Secrets are set in the Heroku dashboard or CLI.

## Environments (planned)

| Environment | Heroku app             | Lifetime                        | Deploys from     | Database                  | Flutterwave                |
| ----------- | ---------------------- | ------------------------------- | ---------------- | ------------------------- | -------------------------- |
| Production  | One app on an Eco dyno | Long-lived                      | `main`, after CI | Atlas production database | Live keys, webhook enabled |
| Review App  | One per pull request   | Destroyed when PR merges/closes | The PR branch    | Atlas preview database    | Test Mode keys, no webhook |
| Local dev   | None                   | n/a                             | n/a              | `server/.env` database    | Test Mode keys             |
| CI / E2E    | None                   | One CI run                      | n/a              | Docker `kicks-test`       | Local mock server          |

- Review Apps are isolated from production: different URL, different Config Vars and a different database. They must never use production's `MONGODB_URI`, JWT secret or Flutterwave live keys.
- Whether Review Apps are created automatically for every PR or on demand is a Pipeline setting to decide when the Pipeline is created.

## MongoDB Atlas

- Production and previews use **separate** Atlas databases, ideally separate clusters or at least separate database users, each with access only to its own database.
- The app selects its database only through `MONGODB_URI`. Nothing in code names a database.
- Atlas network access must allow connections from Heroku dynos. Heroku dyno IPs are not fixed, so this usually means a broad allowlist protected by strong database credentials. Confirm the choice against current Atlas and Heroku guidance.
- Indexes are created by the Mongoose models (`docs/database.md`).
- The E2E suite never touches Atlas. It runs only against the local `kicks-test` container (`docs/testing.md`).

## Config Vars and Secrets (planned)

All values are set as Heroku Config Vars, never committed. `server/.env.example` is the template of names. Production and Review App values must be different.

| Variable                             | Required                 | Production                     | Review App                                |
| ------------------------------------ | ------------------------ | ------------------------------ | ----------------------------------------- |
| `NODE_ENV`                           | Yes                      | `production`                   | `production` (see note on Flutterwave)    |
| `MONGODB_URI`                        | Yes                      | Atlas production URI           | Atlas preview URI                         |
| `JWT_SECRET`                         | Yes (32+ chars)          | Unique random secret           | Different random secret                   |
| `JWT_EXPIRES_IN`                     | No                       | Token lifetime                 | Token lifetime                            |
| `CLIENT_URL`                         | Yes                      | The production app's HTTPS URL | That Review App's own URL                 |
| `FLW_SECRET_KEY`                     | Yes                      | Live secret key                | Test Mode key only                        |
| `FLW_WEBHOOK_SECRET_HASH`            | Yes                      | Dashboard secret hash          | Any placeholder (webhooks don't reach it) |
| `FLW_API_BASE_URL`                   | No                       | Default Flutterwave API        | Default Flutterwave API                   |
| `FLW_CHECKOUT_LOGO_URL`              | No                       | HTTPS logo URL                 | Optional                                  |
| `CHECKOUT_PAYMENT_WINDOW_MINUTES`    | No (default `30`)        | Default                        | Default                                   |
| `RESERVATION_SWEEP_INTERVAL_SECONDS` | No (default `60`)        | Default                        | Default                                   |
| `CLOUDINARY_CLOUD_NAME`              | No (upload off if unset) | Production cloud               | Optional                                  |
| `CLOUDINARY_API_KEY`                 | No                       | Production key                 | Optional                                  |
| `CLOUDINARY_API_SECRET`              | No                       | Production secret              | Optional                                  |
| `CLOUDINARY_FOLDER`                  | No                       | Production folder              | A separate preview folder, if enabled     |
| `PORT`                               | Set by Heroku            | Never set by hand              | Never set by hand                         |

**Never set on Heroku:** `AUTH_RATE_LIMIT_MAX`, `CHECKOUT_RATE_LIMIT_MAX` and `UPLOAD_RATE_LIMIT_MAX`. They are test-only and honoured only when `NODE_ENV=test`, but they must not appear in any deployed environment. `NODE_ENV` must never be `test` on Heroku.

**Client variables:** `DEV_API_PROXY_TARGET` is for the local Vite proxy only. `VITE_API_BASE_URL` is not used. Any future `VITE_` variable is built into public JavaScript, so it must never hold a secret.

### Secret Handling

- Secrets exist only in Config Vars and local, gitignored `.env` files.
- Never paste secrets into `app.json`, the `Procfile`, docs, commit messages, PR descriptions or CI logs.
- Review App secrets are provided through the Pipeline's Review App Config Vars (or generated per app where supported), never copied from production.
- Rotate `JWT_SECRET` if it is exposed. Rotating it signs out every user.

## CI and Deployment Workflow

### CI (implemented)

`.github/workflows/ci.yml` runs on every pull request targeting `main` and every push to `main`:

1. `checks`: `npm ci`, `npm run check` (typecheck, lint, format check), `npm run build`, `npm test` (Jest).
2. `e2e`: Playwright against the Docker `kicks-test` database and a mock Flutterwave server.

CI uses no repository secrets and never connects to a real database.

### Deployment Flow (planned)

1. A feature branch is pushed and a PR is opened (`docs/git-conventions.md`).
2. CI runs. A Review App is created for the PR from the branch, using `app.json`.
3. Reviewers check the PR and its Review App. A human approves and merges.
4. Merging closes the PR, and its Review App is destroyed.
5. CI runs on `main`.
6. The production app deploys `main` automatically, but only after CI passes. This depends on Heroku's GitHub integration with automatic deploys and its "wait for CI to pass" option. **Confirm the option against current Heroku documentation.**

Never deploy to production by pushing directly to Heroku from a local machine, and never bypass CI.

## Flutterwave

How payments work is defined in `docs/payments.md`. On Heroku:

- **Redirect:** the checkout `redirect_url` is built from `CLIENT_URL` (`CLIENT_URL/checkout/confirmation/<orderId>`). In a single-app deployment `CLIENT_URL` is the app's own HTTPS origin, with no path and no trailing slash (the server appends `/checkout/...` directly).
- **Production:** uses the live secret key. In the Flutterwave dashboard, set the webhook URL to `<production URL>/api/payments/flutterwave/webhook` and the secret hash to the value of `FLW_WEBHOOK_SECRET_HASH`.
- **Review Apps:** must use Test Mode keys. Flutterwave has one webhook URL, which points to production, so Review Apps receive no webhooks. Their payments are still confirmed when the customer returns, through the same server-side verification.
- **Live-key guard:** the server refuses a non-Test Mode key only when `NODE_ENV` is not `production`. If Review Apps run with `NODE_ENV=production`, this guard does not protect them, so their `FLW_SECRET_KEY` must be checked by hand to be a Test Mode key.
- **Review App `CLIENT_URL`:** each Review App's URL is different, so `CLIENT_URL` cannot be one fixed value. How to supply it (for example from Heroku-provided app metadata, or a small code change that derives it) is an open decision. **Confirm which variables Heroku exposes to Review Apps before relying on any of them.**

## Cloudinary

- Admin photo upload is optional. If the Cloudinary variables are missing, the server still starts, logs `[images] photo upload not configured`, and upload returns `503`. A malformed value stops startup.
- Production sets all four `CLOUDINARY_*` variables.
- Review Apps can leave upload off, or use a separate preview folder so preview uploads never mix with production photos.
- Saved photo URLs must be local `/images/...` paths or HTTPS URLs in this store's cloud name and folder (`docs/security.md`).

## Database Seeding and the First Administrator

### Seeding

- `npm run seed:products --workspace=@kicks/server` runs through `tsx` with `--env-file=.env`. It refuses to run when `NODE_ENV=production` or against a test database (`server/src/scripts/seed-products.ts`).
- Production is never seeded; products are created by admins.
- Review Apps that run with `NODE_ENV=production` cannot use this script, so they start with whatever the preview database already contains. Options to decide later: keep a shared, hand-seeded preview database, or add a preview-specific seed step. Until then, Review Apps should point at a preview database that already has products.

### First Production Administrator

- Signup always creates customers. `admin:promote` is the only way to make an admin (`docs/admin.md`).
- The npm script runs through `tsx` (a devDependency) with `--env-file=.env`. Neither is available on Heroku after the build, so `heroku run npm run admin:promote` will not work as written.
- The compiled script is part of the server build (`server/dist/scripts/promote-admin.js`), and on Heroku the environment already comes from Config Vars. Running the compiled script in a one-off dyno (`heroku run`) is the likely approach. **Verify this on a Review App before using it in production.**
- The admin signs up through the normal storefront first, then is promoted. Promotion never creates users and only changes `customer` to `admin`.

## Operations

### Logs

- The server logs to stdout and stderr with prefixes such as `[server]`, `[database]`, `[reservations]` and `[images]`. Heroku collects them.
- View them with `heroku logs --app <app> --tail`.
- Logs never contain secrets or connection strings. Keep it that way in new code.

### Releases and Rollback

- Every deploy and every Config Var change creates a new Heroku release.
- Roll back with `heroku releases:rollback [RELEASE] --app <app>`. Without a release ID it rolls back to the previous eligible release.
- Rollback restores code and config only. It does not undo database changes, so schema-changing work must stay backward compatible with the previous release.

### Other

- Restarts and deploys send `SIGTERM`; in-flight stock reservations are recovered by the sweeper on the next start.
- Check the production app after each deploy: storefront loads, a client route refresh works, `/api/products` responds, and logs show `[database] connected to MongoDB`.

## Assumptions to Confirm

Nothing in this section has been verified against external documentation or a real Heroku app. **Known** lists only what this repository's code and configuration show. **To confirm** lists what must be checked against current official documentation, or on a Review App, before it is relied on. Where another section of this document states one of these points more firmly, treat it as unconfirmed until it is resolved here.

### Heroku Node.js Buildpack

- **Known:** the root `package.json` defines the `shared`, `server` and `client` workspaces, a `build` script and a `start` script. TypeScript, Vite and Tailwind are devDependencies, so the build needs them installed. `engines.node` is `>=22.12.0` and `.nvmrc` is `24`.
- **To confirm:**
  - that devDependencies are installed for the build, including when `NODE_ENV=production` is set as a Config Var;
  - that the root `build` script runs automatically, and whether devDependencies are pruned afterwards;
  - that npm workspaces install correctly, and the `@kicks/shared` workspace link and `shared/dist` still work after pruning;
  - how the Node.js version is chosen, and whether `.nvmrc` is read at all.

### app.json and Review App Secrets

- **Known:** `app.json` does not exist. The variables the server requires are listed in [Config Vars](#config-vars-and-secrets-planned). `JWT_SECRET` must be at least 32 characters.
- **To confirm:**
  - the current `app.json` format, including how to declare the buildpack, the dyno formation and size, and required or optional variables;
  - how Review Apps receive secrets from the Pipeline's settings, and who can read them;
  - whether values can be generated per app, and whether a generated value meets the `JWT_SECRET` length rule.

### Review App Environment Variables

- **Known:** the server requires `CLIENT_URL` and does not read any Heroku-provided variable except `PORT`. Each Review App needs its own `CLIENT_URL`.
- **To confirm:**
  - which variables Heroku provides to Review Apps, such as the app name or URL, and whether they must be enabled first;
  - whether they are available at build time, at runtime or both;
  - whether the app's public URL can be derived from them reliably.

### Automatic Deploys and "Wait for CI to Pass"

- **Known:** `.github/workflows/ci.yml` runs on every pull request targeting `main` and every push to `main`, with two jobs: `checks` and `e2e`. A newer push cancels a run still in progress for the same branch or PR.
- **To confirm:**
  - that the "Wait for CI to pass" setting is available and works with GitHub Actions;
  - that it waits for both jobs, and what it does when a run fails or is cancelled;
  - whether Review Apps also wait for CI, or deploy regardless of its result.

### Production Admin Promotion

- **Known:** the server build produces `server/dist/scripts/promote-admin.js`. The script takes one email argument, reads `MONGODB_URI` from the environment, and refuses `NODE_ENV=test` or a database whose name contains "test". The `admin:promote` npm script needs `tsx` and a `.env` file.
- **To confirm:**
  - that the compiled script runs in a one-off dyno, and the exact `heroku run` command and working directory;
  - that Config Vars are available to it and it connects to the intended database;
  - that its result is reported correctly, tested on a Review App first. The preview database name must not contain "test", or the script will refuse to run.

### Express Trust Proxy and Atlas Network Access

- **Known:** `server/src/app.ts` does not set `trust proxy`. The auth, checkout and upload rate limiters set no custom key, so they use the `express-rate-limit` default. The server exits if it cannot connect to MongoDB at startup.
- **To confirm:**
  - the correct `trust proxy` value for Heroku's router, and that clients cannot spoof their IP through forwarded headers;
  - how the installed `express-rate-limit` version behaves behind a proxy;
  - whether Heroku dynos have fixed outbound IPs, and which Atlas network access rule is appropriate.

### Eco Dyno Sleeping and SIGTERM

- **Known:** the reservation sweeper runs only while the web process runs, and startup recovery runs before the server listens. The `SIGTERM` handler is registered once the server is created. It calls `server.close()` without waiting for open requests, stops the sweeper, disconnects from MongoDB and exits.
- **To confirm:**
  - when Eco dynos sleep and wake, their monthly hour limits, and whether Review Apps share those hours;
  - whether waking always starts a new process, so that startup recovery runs;
  - whether a Flutterwave webhook wakes a sleeping dyno, and whether the reply is fast enough for Flutterwave;
  - when Heroku sends `SIGTERM` and how long it waits before killing the process;
  - that `SIGTERM` reaches the Node.js process when it is started through `npm start`.

### Heroku Releases and Rollback

- **Known:** nothing in the repository creates releases or runs migrations. The code has no step that reverses database changes.
- **To confirm:**
  - which actions create a release, including Config Var changes;
  - whether rollback restores Config Vars as well as code, and which releases are eligible;
  - the current rollback command, and how rollback interacts with automatic deploys.

### Flutterwave Webhook URL

- **Known:** the server accepts webhooks at `POST /api/payments/flutterwave/webhook`, checks the `verif-hash` header, and re-verifies the transaction with Flutterwave's API. Payments can also be confirmed when the customer returns.
- **To confirm:**
  - whether Flutterwave allows one webhook URL per account, or separate URLs for Test Mode and live mode;
  - whether Test Mode payments from Review Apps could send events to the production URL, and how production would respond;
  - Flutterwave's webhook timeout and retry behaviour, and whether retries must be enabled.

### Mongoose Index Creation in Production

- **Known:** the models declare indexes, including unique ones that protect user emails, product slugs, carts, checkout keys and payment references. The code does not set `autoIndex` or create indexes explicitly, so it relies on Mongoose's default.
- **To confirm:**
  - that the installed Mongoose version creates these indexes automatically when `NODE_ENV=production`;
  - how index build failures are reported, since a missing unique index would weaken duplicate protection;
  - whether production should keep automatic creation or use a separate, controlled step;
  - that every expected index exists in Atlas after the first deploy.

When an item is confirmed, record the result and its source here, then correct any section that depends on it.

## Known Gaps and Follow-up Tasks

These must be done, each on its own branch and PR, before the first deploy:

1. **Serve the client from Express**: static files from `client/dist` and an SPA fallback, registered after `/api`.
2. **Trust Heroku's proxy** so per-IP rate limits see the real client IP.
3. **Add Helmet** as `docs/security.md` requires, with a content security policy that allows the client's own assets and any Cloudinary and Flutterwave resources it loads.
4. **Decide on CORS**: with a single origin it can stay off; if it is added, restrict it to `CLIENT_URL` (`docs/security.md`).
5. **Pin Node.js** in `engines.node` to match `.nvmrc`.
6. **Add the `Procfile`** with one `web` process.
7. **Add `app.json`** for Review Apps, without secret values.
8. **Decide how Review Apps get `CLIENT_URL`.**
9. **Decide on preview data seeding.**
10. **Confirm the production admin promotion procedure.**
11. **Create the Heroku Pipeline, production app, Review App settings and Atlas databases, and set Config Vars.** This happens outside the repository.
12. **Remove or document `VITE_API_BASE_URL`** in `client/.env.example`, since no code reads it.

When any of these is done, update this document and move the item from Planned to Implemented.
