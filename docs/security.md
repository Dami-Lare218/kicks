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
- Apply rate limiting to checkout routes to help prevent abuse: `POST /api/orders` and `POST /api/orders/:orderId/payment/verify` allow 20 requests per IP per 15 minutes (`server/src/middleware/checkout-rate-limit.ts`). `CHECKOUT_RATE_LIMIT_MAX` may raise this only when `NODE_ENV=test`; it is ignored everywhere else.

## Security Headers

- Use Helmet to configure appropriate HTTP security headers.

## JWT Security

- Use strong JWT secrets.
- Rotate JWT secrets if they are compromised.

## Payment Provider Secrets

- `FLW_SECRET_KEY` and `FLW_WEBHOOK_SECRET_HASH` live only in server environment variables. They are never logged, never prefixed with `VITE_` and never sent to the client.
- Outside production the server refuses any Flutterwave secret key that is not a Test Mode key.
- Flutterwave error bodies are logged on the server and never returned; the client only gets a safe message.

## Flutterwave Webhook Security

- Verify the `verif-hash` header against `FLW_WEBHOOK_SECRET_HASH` with a constant-time comparison before processing anything. A missing or wrong header gets `401`, a signed but malformed payload `400`, and a temporary Flutterwave verification failure `502` (so Flutterwave retries).
- Never mark an order paid from a verified transaction whose amount or currency doesn't match the order. It is flagged `refund_pending` for investigation; no refund is started automatically (see `docs/payments.md`).
- Never trust unverified webhook events. The body only points to a transaction, which the server re-verifies with Flutterwave's API (see `docs/payments.md`).
- Flutterwave's IP addresses change, so the webhook doesn't rely on IP allow-listing.

## User-Generated Content

- Escape user-generated content when rendering it.
- Do not render untrusted user input as executable content.
