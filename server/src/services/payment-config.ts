const DEFAULT_API_BASE_URL = 'https://api.flutterwave.com/v3';
const DEFAULT_PAYMENT_WINDOW_MINUTES = 30;
const DEFAULT_SWEEP_INTERVAL_SECONDS = 60;
/** Flutterwave Test Mode secret keys contain this marker (e.g. `FLWSECK_TEST-…`). */
const TEST_KEY_MARKER = '_TEST';

export interface FlutterwaveConfig {
  /** Server-only. Never logged, never sent to the client. */
  secretKey: string;
  /** Server-only. Compared with the webhook's `verif-hash` header. */
  webhookSecretHash: string;
  apiBaseUrl: string;
  /** Optional HTTPS logo shown on the hosted checkout page. */
  logoUrl: string | null;
  /** The client origin, used to build the payment `redirect_url`. */
  clientUrl: string;
  /** Minutes an unpaid online order holds its stock. */
  paymentWindowMinutes: number;
  /** How often the reservation sweeper runs. */
  sweepIntervalSeconds: number;
}

function readRequired(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`${name} must be set in server/.env (see server/.env.example).`);
  }
  return value;
}

function readPositiveInt(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive whole number.`);
  }
  return value;
}

function readUrl(name: string, value: string): string {
  try {
    const url = new URL(value);
    return url.toString().replace(/\/+$/, '');
  } catch {
    throw new Error(`${name} must be a valid URL.`);
  }
}

/**
 * Reads and validates the Flutterwave settings from the environment. Called at
 * startup so the server fails fast on a missing value. Outside production, any
 * secret key that is not a Test Mode key is refused, so a live key can never be
 * used by accident in development or tests. Error messages name variables only,
 * never their values.
 */
export function getFlutterwaveConfig(env: NodeJS.ProcessEnv = process.env): FlutterwaveConfig {
  const secretKey = readRequired(env, 'FLW_SECRET_KEY');
  if (env.NODE_ENV !== 'production' && !secretKey.includes(TEST_KEY_MARKER)) {
    throw new Error(
      'FLW_SECRET_KEY must be a Flutterwave Test Mode key outside production. Live keys are refused.',
    );
  }

  const logo = env.FLW_CHECKOUT_LOGO_URL?.trim();

  return {
    secretKey,
    webhookSecretHash: readRequired(env, 'FLW_WEBHOOK_SECRET_HASH'),
    apiBaseUrl: readUrl('FLW_API_BASE_URL', env.FLW_API_BASE_URL?.trim() || DEFAULT_API_BASE_URL),
    logoUrl: logo ? readUrl('FLW_CHECKOUT_LOGO_URL', logo) : null,
    clientUrl: readUrl('CLIENT_URL', readRequired(env, 'CLIENT_URL')),
    paymentWindowMinutes: readPositiveInt(
      env,
      'CHECKOUT_PAYMENT_WINDOW_MINUTES',
      DEFAULT_PAYMENT_WINDOW_MINUTES,
    ),
    sweepIntervalSeconds: readPositiveInt(
      env,
      'RESERVATION_SWEEP_INTERVAL_SECONDS',
      DEFAULT_SWEEP_INTERVAL_SECONDS,
    ),
  };
}
