# Testing

## Unit Tests

- Use Jest for testing pure functions, services and Zod schemas.
- Unit test files must use the `*.test.ts` naming convention.
- Place unit test files next to the files they test.
- Use `ts-jest` to run TypeScript unit tests.

## End-to-End Tests

- Use Playwright Test for end-to-end testing.
- The E2E suite is driven by the `run-qa-suite` skill.
- Playwright specification files must use the `*.spec.ts` naming convention.
- Place `playwright.config.ts` at the project root.
- The E2E suite must run in CI.

## Test Database

- E2E tests must run against a separate test database.
- Never run E2E tests against the development or production database.

## Test Independence

- Every test must be independent.
- Tests must not share state.
- Tests must not depend on execution order.
