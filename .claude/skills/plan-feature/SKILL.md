---
name: plan-feature
description: Plans a new Kicks feature before any code is written. Use this automatically whenever the user asks to plan, scope, design or break down a new feature, and at the start of every new feature before implementation begins. It enters Plan Mode, reads the relevant /docs and code, checks current library docs through Context7, writes a technical plan of server, client and shared file changes ending in QA scenarios, waits for explicit approval, then saves the approved plan to ./plans/<current-branch>.md.
---

# Plan Feature

Run this at the start of every new feature, before any code is written. The skill only plans; it never implements.

## 1. Planning workflow

1. **Enter Plan Mode.** Call `EnterPlanMode` (load it with `ToolSearch` if it is deferred) before doing anything else.
2. **Understand the feature.** Restate what the user wants and how it should behave. If the request is ambiguous in a way that changes the plan, ask a focused question.
3. **Inspect the project.** Look at the existing structure in `client/`, `server/` and `shared/` and at the code the feature touches. Read the files themselves; never invent paths.
4. **Read the applicable docs in `/docs`:**
   - Always: `architecture.md`, `database.md`, `api.md`.
   - The feature-area docs that match, for example `auth.md`, `admin.md`, `payments.md`, `ui.md`, `errors-and-validation.md`, `security.md`, `coding-standards.md` or `testing.md`.
5. **Consult Context7.** When a decision depends on an external library's API or version-specific behaviour (Express, Mongoose, React, Stripe, Zod and others), resolve the library and query its docs through Context7. Check installed versions in the relevant `package.json`. If Context7 has no entry for a library, tell the user; do not guess API details.
6. **Identify server and client files** to create or modify.
7. **Identify shared files**: types or Zod schemas in `shared/` to create or modify.

## 2. Technical plan format

Keep the plan short and practical. Use this structure:

```markdown
# Plan: <feature name>

## Objective

<What the feature does and its expected behaviour.>

## Docs Consulted

- docs/<file>.md — <what it decided>
- Context7: <library@version> — <what it confirmed>

## Server

- `server/...` (create | modify) — <brief reason>

## Client

- `client/...` (create | modify) — <brief reason>

## Shared

- `shared/...` (create | modify) — <brief reason> (omit section if none)

## Considerations

- <Dependencies, ordering, security, data access, migrations, env vars, risks.>

## QA Scenarios

- <User does X> → <what should happen>
```

Only list paths you have verified exist, or new paths that follow the conventions in `docs/architecture.md` next to files you have seen.

## 3. QA Scenarios

Every plan ends with `## QA Scenarios`: 3–6 concrete scenarios, one line each, saying what the user does and what should happen. Cover the cases that apply to this feature:

- Happy path.
- Authentication boundary (signed out, expired or missing token).
- Role boundary (customer versus admin).
- Input validation (invalid or missing fields return a `400` shown inline).
- Edge cases (empty states, out-of-stock sizes, duplicates, limits).

Every scenario must be specific to the feature being planned.

## 4. Approval boundary

- Present the plan to the user for review (through `ExitPlanMode`, which shows the plan for approval).
- Wait for **explicit** approval before anything is implemented or saved.
- Do not treat silence, the original feature request, or a vague reply as approval. If the user asks for changes, revise the plan and present it again.
- Do not write or modify application code while planning.

## 5. Save the approved plan

Only after the user explicitly approves:

1. Run `git branch --show-current` to get the current branch name.
2. Create the `plans/` directory if it does not exist. Branch names follow `type/feature-name`, so create any parent folders the path needs (for example `plans/feat/`).
3. Save the approved plan, unchanged, to `./plans/<current-branch>.md`.
4. Confirm the saved file's location to the user.
5. Hand off to the implementation workflow.

Never create or save a plan file before approval.

## 6. Restrictions

- This skill plans features; it does not implement them.
- Never write application code during planning.
- Never commit, push or merge Git changes.
- Follow every applicable rule in `CLAUDE.md` and `/docs`.
