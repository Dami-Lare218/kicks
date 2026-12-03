# Errors and Validation

## Request Validation

- Validate all request input using Zod.
- Validation must happen at the route boundary before the request reaches a controller.
- Shared Zod schemas must live in `/shared`.
- Both the client and server must use the same shared schemas so they validate against consistent rules.

## Validation Errors

- Validation failures must return HTTP status code `400`.
- Return a typed validation error that the client can identify and handle.
- The client must be able to render validation errors inline next to the relevant form fields.

## Unexpected Errors

- Use a single Express error-handling middleware to catch unexpected errors.
- The middleware must log full error context on the server.
- Return a safe, generic error message to the client.

## Security Requirements

- Never expose raw server error messages to the client.
- Never expose stack traces to the client.
- Keep detailed error information in server-side logs.
