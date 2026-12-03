# Coding Standards

## TypeScript

- Use TypeScript across both the client and server.
- Strict mode must remain enabled across the project.

## Formatting and Linting

- Use Prettier for code formatting.
- Use ESLint for code linting.

## Import Order

Imports must follow this order:

1. External packages.
2. Internal aliases.
3. Relative imports.

## Function Conventions

- Use function declarations.
- Explicitly type function parameters and return types.

## Asynchronous Code

- Use `async/await` for asynchronous operations.
- Do not use `.then()` promise chains.

## Error Handling

- Throw real JavaScript `Error` objects.
- Never throw strings as errors.

## Type Safety

- Do not use `any`.
- Do not use `@ts-ignore` without a comment explaining why it is necessary.

## Shared Types

- Define shared types once in `/shared`.
- Import shared types wherever needed.
- Never duplicate shared type definitions across the client and server.
