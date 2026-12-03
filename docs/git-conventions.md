# Git Conventions

## Commit Messages

- Follow Conventional Commits.
- Use these commit types:
  - `feat`
  - `fix`
  - `docs`
  - `refactor`
  - `test`
  - `chore`
- Commit subjects must be short and imperative.

## Branch Naming

- Name branches using the type followed by a descriptive feature or fix name.
- Use the format `type/feature-name`.
- Examples:
  - `feat/product-catalog`
  - `fix/cart-total`

## Feature Development Workflow

- Build each feature on its own branch.
- Do not develop features directly on `main`.
- Merge completed features into `main` through pull requests.
- Never push feature work directly into `main`.

## Pull Request Requirements

- Use pull requests to merge feature branches.
- Keep the Git history clean.
- Require human review and approval before merging.
- Do not merge a pull request without the human review step.
