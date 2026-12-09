import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { HttpError } from '../lib/http-error.js';
import type * as PaymentConfig from './payment-config.js';
import type { PaymentLinkInput } from './flutterwave-client.js';

/** Test-only values; never real credentials. No request leaves the process: fetch is mocked. */
const SECRET_KEY = 'FLWSECK_TEST-unit-secret';
const API_BASE_URL = 'http://localhost:5199/v3';

const getFlutterwaveConfig = jest.fn<typeof PaymentConfig.getFlutterwaveConfig>();
jest.unstable_mockModule('./payment-config.js', () => ({ getFlutterwaveConfig }));

// Load the code under test only after its dependencies are mocked.
const {
  createPaymentLink,
  disablePaymentLink,
  verifyTransactionById,
  verifyTransactionByReference,
} = await import('./flutterwave-client.js');

const fetchMock = jest.fn<typeof fetch>();

function reply(status: number, body: unknown): void {
  fetchMock.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

/** The first request sent: its URL, options and (JSON) body as text. */
function lastRequest(): { url: string; init: RequestInit; body: string } {
  const [input, init = {}] = fetchMock.mock.calls[0] ?? [];
  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.href : (input?.url ?? '');
  const body = typeof init.body === 'string' ? init.body : '';
  return { url, init, body };
}

function requestBody(): Record<string, unknown> {
  return JSON.parse(lastRequest().body) as Record<string, unknown>;
}

/** Everything written to the console during the test. */
function logged(): string {
  const error = jest.mocked(console.error).mock.calls;
  return JSON.stringify(error);
}

async function expect502(promise: Promise<unknown>): Promise<void> {
  let error: unknown = null;
  try {
    await promise;
  } catch (reason) {
    error = reason;
  }
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({
    status: 502,
    message: "We couldn't reach the payment provider. Please try again.",
  });
}

const LINK_INPUT: PaymentLinkInput = {
  txRef: 'KICKS-64b7f0c2a1b2c3d4e5f60900',
  amountKobo: 8_500_000,
  redirectUrl: 'http://localhost:5173/checkout/confirmation/64b7f0c2a1b2c3d4e5f60900',
  customer: { email: 'ada@example.com', name: 'Ada Obi', phoneNumber: '08031234567' },
  description: 'Kicks order #E5F60900',
  orderId: '64b7f0c2a1b2c3d4e5f60900',
  sessionMinutes: 30,
};

const VERIFIED = {
  status: 'success',
  message: 'Transaction fetched successfully',
  data: {
    id: 4_815_162,
    tx_ref: 'KICKS-64b7f0c2a1b2c3d4e5f60900',
    status: 'successful',
    amount: 85_000,
    currency: 'NGN',
    customer: { email: 'ada@example.com' },
  },
};

beforeEach(() => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock);
  fetchMock.mockReset();
  reply(200, { status: 'success', data: {} });
  getFlutterwaveConfig.mockReset();
  getFlutterwaveConfig.mockReturnValue({
    secretKey: SECRET_KEY,
    webhookSecretHash: 'unit-test-webhook-hash',
    apiBaseUrl: API_BASE_URL,
    logoUrl: null,
    clientUrl: 'http://localhost:5173',
    paymentWindowMinutes: 30,
    sweepIntervalSeconds: 60,
  });
});

describe('createPaymentLink', () => {
  it('creates a hosted checkout for the order total in naira and returns its link', async () => {
    reply(200, { status: 'success', data: { link: 'https://checkout.flutterwave.test/pay/x' } });

    const link = await createPaymentLink(LINK_INPUT);

    expect(link).toBe('https://checkout.flutterwave.test/pay/x');
    expect(lastRequest().url).toBe(`${API_BASE_URL}/payments`);
    expect(lastRequest().init.method).toBe('POST');
    expect(requestBody()).toMatchObject({
      tx_ref: LINK_INPUT.txRef,
      amount: 85_000,
      currency: 'NGN',
      redirect_url: LINK_INPUT.redirectUrl,
      customer: { email: 'ada@example.com', name: 'Ada Obi', phone_number: '08031234567' },
      configuration: { session_duration: 30, max_retry_attempt: 3 },
      meta: { orderId: LINK_INPUT.orderId },
    });
  });

  it('sends the secret key only in the Authorization header', async () => {
    reply(200, { status: 'success', data: { link: 'https://checkout.flutterwave.test/pay/x' } });

    await createPaymentLink(LINK_INPUT);

    expect(lastRequest().init.headers).toMatchObject({ Authorization: `Bearer ${SECRET_KEY}` });
    expect(lastRequest().body).not.toContain(SECRET_KEY);
  });

  it('refuses a total that is not a whole number of naira without calling Flutterwave', async () => {
    await expect(createPaymentLink({ ...LINK_INPUT, amountKobo: 8_500_050 })).rejects.toThrow(
      'whole number of naira',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 502 when Flutterwave returns no link', async () => {
    reply(400, { status: 'error', message: 'Invalid currency' });

    await expect502(createPaymentLink(LINK_INPUT));
  });
});

describe('verifying transactions', () => {
  it('returns the verified transaction with its ID as a string', async () => {
    reply(200, VERIFIED);

    await expect(verifyTransactionById('4815162')).resolves.toEqual({
      id: '4815162',
      txRef: 'KICKS-64b7f0c2a1b2c3d4e5f60900',
      status: 'successful',
      amount: 85_000,
      currency: 'NGN',
    });
    expect(lastRequest().url).toBe(`${API_BASE_URL}/transactions/4815162/verify`);
  });

  it('verifies by reference with the reference encoded in the query', async () => {
    reply(200, VERIFIED);

    await verifyTransactionByReference('KICKS-a&b');

    expect(lastRequest().url).toBe(
      `${API_BASE_URL}/transactions/verify_by_reference?tx_ref=KICKS-a%26b`,
    );
  });

  it.each([400, 404])(
    'returns null when Flutterwave has no such transaction (HTTP %i)',
    async (status) => {
      reply(status, {
        status: 'error',
        message: 'No transaction was found for this id',
        data: null,
      });

      await expect(verifyTransactionById('4815162')).resolves.toBeNull();
    },
  );

  it('returns null for a recognised no-transaction answer that has no data key', async () => {
    reply(404, { status: 'error', message: 'No transaction was found for this id' });

    await expect(verifyTransactionById('4815162')).resolves.toBeNull();
  });

  it('never reads a server error as "no transaction", even with that message', async () => {
    reply(500, { status: 'error', message: 'No transaction was found for this id', data: null });

    await expect502(verifyTransactionById('4815162'));
  });

  it('never reads an error with another message as "no transaction"', async () => {
    reply(404, { status: 'error', message: 'Resource not found', data: null });

    await expect502(verifyTransactionById('4815162'));
  });

  it.each([401, 403, 429])(
    'never reads HTTP %i as "no transaction", so stock is not released on a guess',
    async (status) => {
      reply(status, {
        status: 'error',
        message: 'No transaction was found for this id',
        data: null,
      });

      await expect502(verifyTransactionById('4815162'));
    },
  );

  it('answers 502 when Flutterwave is unreachable, without logging the secret', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect502(verifyTransactionByReference('KICKS-1'));
    expect(logged()).not.toContain(SECRET_KEY);
  });

  it.each([
    ['a server error', 500, { status: 'error', message: 'Internal error' }],
    ['an unexpected body', 200, { hello: 'world' }],
    ['a transaction with an unexpected shape', 200, { status: 'success', data: { id: 1 } }],
  ])('answers 502 for %s', async (_label, status, body) => {
    reply(status, body);

    await expect502(verifyTransactionById('4815162'));
  });

  it('answers 502 for a body that is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 504 }));

    await expect502(verifyTransactionById('4815162'));
  });
});

describe('disablePaymentLink', () => {
  it('asks Flutterwave to disable the link', async () => {
    await disablePaymentLink('https://checkout.flutterwave.test/pay/x');

    expect(lastRequest().url).toBe(`${API_BASE_URL}/payments/link/disable`);
    expect(requestBody()).toEqual({ link: 'https://checkout.flutterwave.test/pay/x' });
  });

  it('never fails, even when Flutterwave is unreachable', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));

    await expect(
      disablePaymentLink('https://checkout.flutterwave.test/pay/x'),
    ).resolves.toBeUndefined();
  });
});
