import { z } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { koboToFlutterwaveAmount } from './flutterwave-amount.js';
import { getFlutterwaveConfig } from './payment-config.js';

/**
 * A thin wrapper around the Flutterwave v3 REST API (no SDK). Server-only: the
 * secret key is sent in the `Authorization` header and never logged. Failures
 * are logged here in detail and rethrown as a safe `HttpError(502)`.
 */

const REQUEST_TIMEOUT_MS = 10_000;
const PROVIDER_UNAVAILABLE = "We couldn't reach the payment provider. Please try again.";
const MAX_RETRY_ATTEMPTS = 3;

const envelopeSchema = z.object({
  status: z.string(),
  message: z.string().optional(),
  // Optional: Flutterwave's docs don't show whether error bodies (such as "no
  // transaction") include `data`. Its absence alone never makes a reply valid
  // or invalid; success paths still parse `data` with their own schema.
  data: z.unknown().optional(),
});

type Envelope = z.infer<typeof envelopeSchema>;

const paymentLinkDataSchema = z.object({ link: z.url() });

const transactionSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  tx_ref: z.string(),
  status: z.string(),
  amount: z.number(),
  currency: z.string(),
});

/** A transaction as Flutterwave's verify endpoint reports it. */
export interface VerifiedTransaction {
  id: string;
  txRef: string;
  /** `successful`, `failed` or `pending`. */
  status: string;
  /** In Flutterwave's unit (see flutterwave-amount.ts). */
  amount: number;
  currency: string;
}

/** The result of a verify call: the transaction, or `null` when Flutterwave has none. */
export type VerifyResult = VerifiedTransaction | null;

interface CallOptions {
  method: 'GET' | 'POST';
  body?: unknown;
}

interface CallResult {
  httpStatus: number;
  envelope: Envelope;
}

function logFailure(operation: string, detail: string): void {
  console.error(`[payments] flutterwave ${operation} failed: ${detail}`);
}

async function callFlutterwave(
  operation: string,
  path: string,
  options: CallOptions,
): Promise<CallResult> {
  const config = getFlutterwaveConfig();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    Authorization: `Bearer ${config.secretKey}`,
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      method: options.method,
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    logFailure(operation, `unreachable (${error instanceof Error ? error.name : 'unknown'})`);
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    logFailure(operation, `HTTP ${response.status} with a non-JSON body`);
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }

  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) {
    logFailure(operation, `HTTP ${response.status} with an unexpected body`);
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }
  return { httpStatus: response.status, envelope: envelope.data };
}

/**
 * Flutterwave answers a verify call for an unknown transaction with
 * `{ status: 'error', message: 'No transaction was found for this id' }`. Only
 * that answer means "no transaction"; any other error (bad key, rate limit,
 * outage) is a failure, so stock is never released on a guess.
 * The HTTP status for this case is not documented, so it is not relied on.
 */
function isNoTransaction({ httpStatus, envelope }: CallResult): boolean {
  return (
    envelope.status === 'error' &&
    httpStatus >= 400 &&
    httpStatus < 500 &&
    httpStatus !== 401 &&
    httpStatus !== 403 &&
    httpStatus !== 429 &&
    /no transaction/i.test(envelope.message ?? '')
  );
}

function toVerifyResult(operation: string, result: CallResult): VerifyResult {
  if (isNoTransaction(result)) {
    return null;
  }
  if (result.envelope.status !== 'success') {
    logFailure(operation, `HTTP ${result.httpStatus}: ${result.envelope.message ?? 'no message'}`);
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }
  const transaction = transactionSchema.safeParse(result.envelope.data);
  if (!transaction.success) {
    logFailure(operation, 'the transaction had an unexpected shape');
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }
  const { id, tx_ref: txRef, status, amount, currency } = transaction.data;
  return { id, txRef, status, amount, currency };
}

export interface PaymentLinkInput {
  txRef: string;
  /** The order total in kobo; converted once, in flutterwave-amount.ts. */
  amountKobo: number;
  redirectUrl: string;
  customer: { email: string; name: string; phoneNumber: string };
  description: string;
  orderId: string;
  sessionMinutes: number;
}

/**
 * Creates a hosted checkout link (`POST /v3/payments`) and returns `data.link`.
 *
 * Field names follow Flutterwave's API reference. Two names differ between
 * Flutterwave's own pages and are to be confirmed in the sandbox:
 * - `customer.phone_number` (API reference) vs `phonenumber` (older examples);
 * - `configuration` (API reference) vs `configurations` (the Node.js example).
 * Either way the session limit is only a convenience: expiry is enforced by the
 * reservation sweeper, which verifies with Flutterwave before releasing stock.
 */
export async function createPaymentLink(input: PaymentLinkInput): Promise<string> {
  const config = getFlutterwaveConfig();
  const body = {
    tx_ref: input.txRef,
    amount: koboToFlutterwaveAmount(input.amountKobo),
    currency: 'NGN',
    redirect_url: input.redirectUrl,
    customer: {
      email: input.customer.email,
      name: input.customer.name,
      phone_number: input.customer.phoneNumber,
    },
    customizations: {
      title: 'Kicks',
      description: input.description,
      ...(config.logoUrl ? { logo: config.logoUrl } : {}),
    },
    configuration: {
      session_duration: input.sessionMinutes,
      max_retry_attempt: MAX_RETRY_ATTEMPTS,
    },
    meta: { orderId: input.orderId },
  };

  const result = await callFlutterwave('create payment link', '/payments', {
    method: 'POST',
    body,
  });
  const data = paymentLinkDataSchema.safeParse(result.envelope.data);
  if (result.envelope.status !== 'success' || !data.success) {
    logFailure(
      'create payment link',
      `HTTP ${result.httpStatus}: ${result.envelope.message ?? 'no link returned'}`,
    );
    throw new HttpError(502, PROVIDER_UNAVAILABLE);
  }
  return data.data.link;
}

/** `GET /v3/transactions/{id}/verify`: the transaction, or `null` if Flutterwave has none. */
export async function verifyTransactionById(transactionId: string): Promise<VerifyResult> {
  const result = await callFlutterwave(
    'verify transaction',
    `/transactions/${encodeURIComponent(transactionId)}/verify`,
    { method: 'GET' },
  );
  return toVerifyResult('verify transaction', result);
}

/** `GET /v3/transactions/verify_by_reference?tx_ref=…`: the transaction, or `null` if none. */
export async function verifyTransactionByReference(txRef: string): Promise<VerifyResult> {
  const result = await callFlutterwave(
    'verify by reference',
    `/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`,
    { method: 'GET' },
  );
  return toVerifyResult('verify by reference', result);
}

/**
 * Disables a hosted checkout link (`POST /v3/payments/link/disable`), so a
 * cancelled order can't be paid later. Best effort: failures are logged and
 * never thrown, because a late payment is still caught and flagged for refund.
 */
export async function disablePaymentLink(link: string): Promise<void> {
  try {
    const result = await callFlutterwave('disable payment link', '/payments/link/disable', {
      method: 'POST',
      body: { link },
    });
    if (result.envelope.status !== 'success') {
      logFailure(
        'disable payment link',
        `HTTP ${result.httpStatus}: ${result.envelope.message ?? 'no message'}`,
      );
    }
  } catch {
    // Already logged by callFlutterwave.
  }
}
