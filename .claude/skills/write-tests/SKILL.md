---
name: write-tests
description: Writes Jest unit tests for a Kicks feature, following docs/testing.md. Use this automatically whenever the user asks to write, add or create tests, unit tests or test coverage for a feature, a branch or specific code, including right after a feature has been implemented with create-feature. It reads docs/testing.md first, then the feature's plan and code, checks current Jest docs through Context7, and writes `*.test.ts` files next to the code they test. It writes tests only; it never runs tests, runs QA or Playwright, or commits, and it stops with a 2–3 line report.
---

# Write Tests

Run this after a feature has been implemented. The skill writes Jest unit tests; it never runs them, runs QA or touches Git history.

## 1. Workflow

1. **Read `docs/testing.md` first.** It is the source of truth for the framework, file naming, file location and test rules. If anything below conflicts with it, `docs/testing.md` wins.
2. **Identify the feature.** Run `git branch --show-current` and read `./plans/<current-branch>.md` if it exists. Its file lists and **QA Scenarios** show what was built and which behaviours matter. If the user named specific code instead, test that. If it is unclear what to test, ask one focused question.
3. **Read the code under test** and its neighbours. Read `docs/coding-standards.md`, and any feature doc whose rules the code enforces (for example `docs/auth.md`, `docs/errors-and-validation.md`, `docs/security.md`), so the tests assert those rules.
4. **Check the test setup.** Jest and `ts-jest` are configured in the root `jest.config.js` (one project per workspace) with a root `npm test` script, as described in `docs/testing.md`. Confirm this is still the case for the workspace being tested. If it is not, **stop and tell the user** what is missing and what setup is needed. Do not install packages, add config or change scripts without explicit approval.
5. **Consult Context7.** Before relying on Jest or `ts-jest` APIs or configuration (matchers, mocking, ESM support), resolve the library and query its docs through Context7, using the installed versions. If Context7 has no entry, tell the user; do not guess.
6. **Write the tests** following the rules below.

## 2. What to test

`docs/testing.md` scopes Jest to **pure functions, services and Zod schemas**. For a feature, cover:

- **Shared Zod schemas** (`shared/src/schemas/...`): valid input passes; each invalid or missing field fails with the expected message; transforms such as trimming and lowercasing apply; unknown keys are stripped.
- **Services** (`server/src/services/...`): the happy path, each error branch with its HTTP status (for example `400`, `401`, `409`), and security rules such as role defaults, no user enumeration and never returning secrets. Mock the database and external modules; never connect to a real database.
- **Pure helpers** (`client/src/lib/...`, `server/src/lib/...`, `shared/src/...`): inputs, outputs and edge cases.

Leave UI flows, routing and full request journeys to the E2E suite (`run-qa-suite`); do not write Playwright specs here.

## 3. Test rules

- Name unit test files `*.test.ts` and place each one **next to the file it tests**, as `docs/testing.md` requires (for example `shared/src/schemas/auth.test.ts`).
- Every test is **independent**: no shared mutable state, no dependence on execution order. Reset mocks and environment variables in `beforeEach` or `afterEach`.
- Use the **separate test database rule**: unit tests must not touch the development or production database. Mock Mongoose models instead.
- Set test-only values (for example `JWT_SECRET`) inside the test file. Never read or print a real `.env`.
- Follow `docs/coding-standards.md`: TypeScript, `async/await`, explicit types, no `any`, import order. Name each test by the behaviour it checks (for example `rejects a password shorter than 8 characters`).
- Assert on behaviour and public results, not on implementation details.
- Do not change application code to make it testable. If code cannot be tested without a change, stop and explain what change is needed.

## 4. Jest ESM and module mocking

Kicks runs Jest in **ESM mode**: every workspace is `"type": "module"`, ts-jest compiles TypeScript to ESM (`jest.config.js` at the root), and Jest runs with Node's `--experimental-vm-modules` flag. This changes how tests are written:

- Import test APIs explicitly from `@jest/globals` (`describe`, `it`, `expect`, `jest`, `beforeEach` …). There are no global Jest types.
- Import source modules the way the code does: NodeNext `.js` specifiers for relative imports in `server/` and `shared/` (for example `../services/auth-service.js`), `@kicks/shared` for shared code, and `@/…` in `client/`. `jest.config.js` maps these.
- **Do not use `jest.mock()` for module mocking.** In ESM, static imports are evaluated before any code runs, so `jest.mock()` is not hoisted and silently fails to mock.
- **Mock modules with `jest.unstable_mockModule()`, then load them with a dynamic `await import()`.** The factory is required. Both the mocked module and the module under test (which imports it) must be loaded with `await import()` **after** the mock is registered, never with a static `import`:

  ```ts
  import { beforeEach, describe, expect, it, jest } from '@jest/globals';

  const findOne = jest.fn();
  jest.unstable_mockModule('../models/user.js', () => ({ User: { findOne } }));

  // Load the code under test only after its dependencies are mocked.
  const { logIn } = await import('./auth-service.js');

  describe('logIn', () => {
    beforeEach(() => {
      findOne.mockReset();
    });

    it('rejects an unknown email with 401', async () => {
      findOne.mockReturnValue({ select: jest.fn(() => Promise.resolve(null)) });
      await expect(logIn({ email: 'a@b.co', password: 'secret123' })).rejects.toMatchObject({
        status: 401,
      });
    });
  });
  ```

- Register each module mock **once**, at the top of the file. Re-mocking a module that has already been imported does not replace it, so vary behaviour per test through the mock functions (`mockReturnValue`, `mockResolvedValue`, `mockImplementation`) and reset them in `beforeEach`.
- The mocked specifier must resolve to the same file that the code under test imports (for example `'../models/user.js'` from `server/src/services/`).
- Spying on a method of an object that is already imported (`jest.spyOn(object, 'method')`) works normally and needs no module mock.

## 5. Strict scope boundaries

This skill writes unit tests only. It must **not**:

- Run tests (`npm test`, `jest` or similar).
- Run QA, Playwright or the `run-qa-suite` workflow.
- Write E2E specs (`*.spec.ts`).
- Install packages or change config without explicit approval.
- Modify application code.
- Commit, push, or open or merge pull requests.

## 6. Completion and handoff

When the tests are written:

1. Stop writing tests.
2. Give a concise 2–3 line report: which test files were added and what behaviours they cover.
3. Hand control back to the user clearly (for example: "Tests written, not run. Run them when you're ready, or use `run-qa-suite` for E2E.").

Do not run tests, QA or Git operations automatically.
