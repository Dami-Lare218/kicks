---
name: create-feature
description: Implements a Kicks feature whose plan has already been approved. Use this automatically whenever the user asks to build, implement or develop a feature that has an approved plan in ./plans/<current-branch>.md. It reads that plan and the relevant /docs, inspects the existing code, checks current library docs through Context7, writes the implementation code within the approved scope, then stops with a short report. It does not write or run tests, run QA, or commit, push or open pull requests.
---

# Create Feature

Run this only after an approved feature plan exists (saved by the `plan-feature` skill). The skill writes implementation code; it never tests, runs QA or touches Git history.

## 1. Implementation workflow

1. **Find the approved plan.** Run `git branch --show-current` and read `./plans/<current-branch>.md`. Branch names follow `type/feature-name`, so the plan sits in a subfolder (for example `plans/feat/cart.md`). If no plan exists for this branch, stop and tell the user to plan the feature first with `plan-feature`; do not implement without one.
2. **Read the docs.** Read every doc the plan's **Docs Consulted** section lists, plus the applicable files in `/docs`: `architecture.md`, `database.md`, `api.md`, `auth.md`, `ui.md`, `security.md`, `coding-standards.md`, `errors-and-validation.md`, and any feature-area doc such as `admin.md` or `payments.md`.
3. **Inspect the existing code.** Read each file before changing it, and look at neighbouring files to match their patterns.
4. **Consult Context7.** Before using an external library's API, configuration or version-specific behaviour (Express, Mongoose, React, Stripe, Zod and others), resolve the library and query its docs through Context7. Check the installed version in the relevant `package.json`.
5. **No Context7 entry → tell the user.** If Context7 has no entry for a required library, tell the user before going on. Do not guess or invent API details.
6. **Implement.** Build the feature as the plan describes, following the project's conventions.
7. **Stay in scope.** If implementation shows the plan needs a significant change (new files or endpoints, a schema change, a new dependency, different behaviour), stop, explain why, and wait for the user's approval before expanding the scope.

## 2. Implementation rules

- Follow the approved plan.
- Follow `CLAUDE.md` and every relevant `/docs` convention.
- Use the existing architecture and folder organisation from `docs/architecture.md`.
- Use shared types and Zod schemas from `shared/` where they apply; add new ones there rather than duplicating them in `client/` or `server/`.
- Follow `docs/coding-standards.md`.
- Apply the security and authentication rules in `docs/security.md`, `docs/auth.md` and any feature doc that covers them.
- Do not add unrelated features or unnecessary refactoring.
- Do not install packages unless the approved plan names them; otherwise ask first.

## 3. Strict scope boundaries

This skill writes implementation code only. It must **not**:

- Write unit tests or E2E tests.
- Run tests.
- Run QA or Playwright.
- Commit changes.
- Push changes.
- Open or merge pull requests.

The user starts testing and QA separately through the `write-tests` and `run-qa-suite` workflows.

## 4. Completion and handoff

When the implementation is complete:

1. Stop implementing.
2. Give a concise 2–3 line report: what was built and the main files changed.
3. Hand control back to the user clearly (for example: "Ready for your review. Run `write-tests` or `run-qa-suite` when you want to test it.").

Do not trigger testing, QA or Git operations automatically.
