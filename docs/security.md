# Security

## Environment Variables and Secrets

- All secrets must be stored in environment variables.
- Never hardcode secrets in application code or commit them to the repository.
- `.env` files must be included in `.gitignore`.
- `.env.example` must be committed as a template showing the required environment variables without exposing real secrets.

## CORS

- Restrict CORS to the known client origin.
- Do not allow unrestricted origins.

## Password Security

- Hash all passwords using bcrypt.
- Never store plain-text passwords.

## Rate Limiting

- Apply rate limiting to authentication routes: 10 attempts per IP per 15 minutes. `AUTH_RATE_LIMIT_MAX` may raise this only when `NODE_ENV=test`, for the isolated E2E environment. It is ignored everywhere else (see `docs/testing.md`).
- Apply rate limiting to checkout routes to help prevent abuse.

## Security Headers

- Use Helmet to configure appropriate HTTP security headers.

## JWT Security

- Use strong JWT secrets.
- Rotate JWT secrets if they are compromised.

## Stripe Webhook Security

- Verify Stripe webhook signatures before trusting or processing webhook payloads.
- Never trust unverified webhook events.

## User-Generated Content

- Escape user-generated content when rendering it.
- Do not render untrusted user input as executable content.
