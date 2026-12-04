---
name: run-qa-suite
description: Runs the end-to-end QA suite for a Kicks feature with Playwright Test, following docs/testing.md. Use this automatically whenever the user asks to run QA, run or execute the QA suite, run end-to-end or E2E tests, or QA-test a feature or branch. It reads docs/testing.md first, reads ./plans/<current-branch>.md and extracts its QA Scenarios, writes one Playwright `*.spec.ts` per scenario, verifies that a separate test database is configured (and stops if it is not), runs the specs, and reports every scenario as PASS or FAIL. On any failure it stops and waits for the user. It never modifies application code, fixes failures, invents scenarios, or commits.
---

# Run QA Suite

Run this after a feature has been implemented (and usually unit-tested with `write-tests`). The skill turns the plan's **QA Scenarios** into Playwright Test specs, runs them against a **dedicated test database**, and reports the result for each scenario. It reports results. It does not repair anything.

## 1. Workflow

1. **Read `docs/testing.md` first.** It is the source of truth for Playwright, spec naming, config location, the test database and test independence. If anything below conflicts with it, `docs/testing.md` wins.
2. **Identify the feature.** Run `git branch --show-current` and read `./plans/<current-branch>.md` (for example `feat/auth` → `./plans/feat/auth.md`). If the plan file does not exist, **stop and tell the user**. Do not guess the feature from the code.
3. **Extract the QA Scenarios.** Copy the plan's `## QA Scenarios` section exactly, numbering each scenario (QA-1, QA-2 …) in plan order. If the section is missing or empty, **stop and tell the user**. These scenarios are the full scope. Do not add, merge away or reinterpret any of them.
4. **Read the context the specs need.** Read `docs/auth.md`, `docs/api.md`, `docs/errors-and-validation.md`, `docs/security.md` and any other doc the plan lists under _Docs Consulted_, then read the feature code (routes, pages, forms, components) to find the real URLs, labels, roles and response shapes. Only read the code. Never edit it.
5. **Check the Playwright setup** (section 2). If anything is missing, stop and report.
6. **Verify the test database** (section 3). If verification fails, stop and report.
7. **Consult Context7.** Before relying on Playwright Test APIs or config (`defineConfig`, `webServer`, `test`, `expect`, locators, `request`, viewport), resolve the library and query its docs through Context7, using the installed `@playwright/test` version. If Context7 has no entry, tell the user. Do not guess.
8. **Write the specs** (section 4).
9. **Run the suite once** (section 5) and **report** (section 6).
10. **Stop.** On any failure, wait for the user's instructions.

## 2. Playwright setup check

Confirm all of the following before writing or running anything:

- `@playwright/test` is installed as a root dev dependency (it appears in the root `package.json` and in `node_modules/@playwright/test`).
- `playwright.config.ts` exists **at the project root**, as `docs/testing.md` requires.
- The Playwright browsers it uses are installed.
- The config starts (or targets) the server and client in a way that section 3 can verify. In particular, the API server must receive the test database connection string.

If any item is missing, **stop and tell the user** exactly what is missing and propose the setup (packages, a root `playwright.config.ts` with its `testDir`, `webServer` and `baseURL`, and test env wiring). **Do not install packages, run `npx playwright install`, create or change `playwright.config.ts`, add scripts, or create env files without explicit approval.** Once approved, use the root config's conventions (`testDir`, `baseURL`, projects, reporters) and never put a second Playwright config anywhere else.

## 3. Test database safety gate (mandatory, before every run)

E2E tests must run against a **separate test database**, never the development or production database (`docs/testing.md`). Check this explicitly before every run. A setup that worked on a previous run still has to be checked again.

Check every item. **All must pass**:

1. **Explicit test connection string.** The API server started for E2E receives a MongoDB URI that comes from a dedicated test source, for example a `webServer.env` entry in `playwright.config.ts` that reads a test-only variable or file such as `server/.env.test`. A URI that is only inherited from `server/.env`, the shell, or the server's defaults **fails** the check.
2. **Clearly a test database.** The database name in that URI clearly marks it as a test database (for example `kicks-test` or `kicks_test`).
3. **Different from development.** That database is not the one in `server/.env`'s `MONGODB_URI`. Compare host and database name. If both match, the check **fails**.
4. **Not production.** Nothing indicates a production cluster or database (production hostnames, `NODE_ENV=production`, a database name without a test marker). If in doubt, the check **fails**.
5. **No silent reuse of a dev server.** A running dev API server is connected to the development database. The API server's `webServer` entry must not reuse an existing server (`reuseExistingServer` must be `false` for it, or the config must otherwise ensure the server is started with the test env). If the API port is already in use, **stop and ask the user** to stop their dev server. Never run against it.
6. **Test-only secrets.** `JWT_SECRET` and any other secret the server needs come from the test configuration and are not production secrets.

**Secrets handling:** you may read env files only to compare hosts and database names. Never print, log or copy credentials, passwords or secrets. Redact `user:password@` as `<credentials>@` in anything you report.

**If any check fails:** stop before running anything. Report which check failed and what must be configured (for example: "Add `server/.env.test` with `MONGODB_URI=mongodb://127.0.0.1:27017/kicks-test` and a test `JWT_SECRET`, and pass it to the API server through `webServer.env` with `reuseExistingServer: false`"). **Never fall back to the development database**, never point the tests at it "just this once", and never edit `server/.env`.

When everything passes, state the verified target in one redacted line (for example `Test DB: mongodb://127.0.0.1:27017/kicks-test, separate from dev kicks ✓`).

## 4. Writing the specs

- **One scenario → one spec file.** Name it `*.spec.ts` (required by `docs/testing.md`) in kebab-case after the scenario, inside a folder for the feature under the root config's `testDir` (for example `e2e/auth/signup-new-customer.spec.ts`, where the feature folder is the branch name without its `type/` prefix). If the config already sets a different layout, follow it.
- **Traceable titles.** Each spec's top-level `test.describe` (or `test`) title starts with its ID and the scenario's wording, for example `QA-1: A new visitor signs up …`, so each result maps back to the plan.
- **Cover the whole scenario, nothing more.** Assert every outcome the scenario states (status codes, redirects, visible text, inline errors, stored token, role, keyboard behaviour, viewport sizes). Do not add assertions or cases the scenario does not mention. If a scenario cannot be tested as written (it is ambiguous, or the expected element does not exist), do not invent behaviour. Mark it as blocked and explain it in the report.
- **Test independence** (`docs/testing.md`): every test creates its own data (for example a unique email per test, such as `qa-<random>@example.test`), shares no state with other tests, and does not depend on execution order. Shared helpers (for example a `signUpViaApi()` helper) go in a helper file in the feature folder, not in shared mutable state.
- **Observe through the app.** Prefer the UI and the public API (`request` fixture, `/api/...`) to check outcomes. If a scenario needs direct database inspection, connect **only** to the URI verified in section 3, and never write fixtures into any other database.
- **Use the app as it is.** Use accessible locators (role, label, text) that match the real UI. Do not add `data-testid`s or otherwise change application code to make a spec easier to write.
- **Known server limits.** If a behaviour of the app, such as the auth rate limit, would stop the scenarios from running as written, do not disable or bypass it in application code. Report it to the user before running.
- **Coding standards:** follow `docs/coding-standards.md` (TypeScript, async/await, explicit types, no `any`, import order).
- The spec files are ordinary project files for the user to review and commit later. **Do not commit them.**

## 5. Running the suite

- Re-run the section 3 safety gate right before running.
- Run the feature's specs once from the project root through the root config, with no retries and a per-test reporter, for example `npx playwright test e2e/auth --retries=0 --reporter=list`.
- Do not re-run failing tests to "see if they pass", change timeouts to force a pass, or skip, `.fixme` or `.only` any test.

## 6. Reporting

Report every QA scenario on its own line, in plan order:

| ID   | Scenario (short)               | Result | Explanation                                          |
| ---- | ------------------------------ | ------ | ---------------------------------------------------- |
| QA-1 | Signup lands on `/` as Ada Obi | PASS   | 201, redirected to `/`, menu shows email and Log out |
| QA-2 | Login, reload, wrong password  | FAIL   | Error text was "Login failed", not "Invalid email…"  |

- The result is `PASS` or `FAIL`. A scenario that did not run (because of a setup blocker or an untestable scenario) is reported as `FAIL`, with the reason.
- Each explanation is **one line**: for a failure, say what was expected and what actually happened (quote the assertion message), with the spec file path.
- End with the totals (for example `4 passed, 2 failed`) and the verified test database line.

## 7. On failure: stop

If **any** scenario fails:

1. Report as in section 6.
2. **Stop immediately and wait for the user's instructions.**
3. Do not fix application code, do not rewrite, weaken or delete the failing spec, do not change config to work around the failure, and do not suggest that the failure is acceptable. You may add one line on the likely cause if it is obvious from the error, but take no action on it.

## 8. Strict scope boundaries

This skill must **not**:

- Modify application code (anything in `client/`, `server/` or `shared/`), including to fix bugs or add test hooks.
- Fix failures or rewrite failing tests.
- Use the development or production database, or fall back to it for any reason.
- Invent, extend or drop QA scenarios. The plan's QA Scenarios section is the whole scope.
- Write Jest unit tests (`*.test.ts`). That is `write-tests`.
- Install packages, install browsers, or create or change config, scripts or env files without explicit approval.
- Print or expose secrets or credentials.
- Commit, push, or open or merge pull requests.

## 9. Completion and handoff

When the run is done:

- **All passed:** give the section 6 report and hand control back (for example: "QA passed. Specs are in `e2e/auth/`, uncommitted, ready for your review.").
- **Any failed or blocked:** give the section 6 report and stop. Wait for the user's instructions.

Do not run Git operations or start other work automatically.
