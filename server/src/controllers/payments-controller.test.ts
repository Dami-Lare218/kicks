import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request } from 'express';

import { HttpError } from '../lib/http-error.js';
import type { PaymentReference } from '../services/order-service.js';
import type { FlutterwaveConfig } from '../services/payment-config.js';

/** A test-only value; never a real secret hash. */
const WEBHOOK_SECRET = 'unit-test-webhook-hash';

const confirmFlutterwavePayment = jest.fn<(reference: PaymentReference) => Promise<unknown>>();
const getFlutterwaveConfig = jest.fn<() => FlutterwaveConfig>();

jest.unstable_mockModule('../services/order-service.js', () => ({ confirmFlutterwavePayment }));
jest.unstable_mockModule('../services/payment-config.js', () => ({ getFlutterwaveConfig }));

// Load the code under test only after its dependencies are mocked.
const { flutterwaveWebhook } = await import('./payments-controller.js');

interface FakeResponse {
  status: jest.Mock<(code: number) => FakeResponse>;
  json: jest.Mock<(body: unknown) => FakeResponse>;
}

function fakeResponse(): FakeResponse {
  const res: FakeResponse = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
}

/** A delivery with these headers; by default it carries the correct `verif-hash`. */
function webhookRequest(
  body: unknown,
  headers: Record<string, string> = { 'verif-hash': WEBHOOK_SECRET },
): Request {
  return {
    body,
    get: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
}

async function deliver(req: Request, res: FakeResponse): Promise<void> {
  await flutterwaveWebhook(req as never, res as never);
}

/** Expects the delivery to fail with an HttpError of this status. */
async function expectStatus(promise: Promise<unknown>, status: number): Promise<void> {
  let error: unknown = null;
  try {
    await promise;
  } catch (reason) {
    error = reason;
  }
  expect(error).toBeInstanceOf(HttpError);
  expect(error).toMatchObject({ status });
}

const CHARGE_COMPLETED = {
  event: 'charge.completed',
  data: { id: 4_815_162, tx_ref: 'KICKS-64b7f0c2a1b2c3d4e5f60900', status: 'successful' },
};

beforeEach(() => {
  confirmFlutterwavePayment.mockReset();
  confirmFlutterwavePayment.mockResolvedValue(null);
  getFlutterwaveConfig.mockReset();
  getFlutterwaveConfig.mockReturnValue({
    secretKey: 'FLWSECK_TEST-unit',
    webhookSecretHash: WEBHOOK_SECRET,
    apiBaseUrl: 'http://localhost:5199/v3',
    logoUrl: null,
    clientUrl: 'http://localhost:5173',
    paymentWindowMinutes: 30,
    sweepIntervalSeconds: 60,
  });
});

describe('flutterwaveWebhook', () => {
  it('replies 200 after verifying a signed charge.completed by its transaction ID only', async () => {
    const res = fakeResponse();

    await deliver(webhookRequest(CHARGE_COMPLETED), res);

    // The body's tx_ref and status are never trusted: only the ID is passed on for verification.
    expect(confirmFlutterwavePayment).toHaveBeenCalledWith({ transactionId: '4815162' });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { received: true } });
  });

  it('accepts a transaction ID sent as a numeric string', async () => {
    const res = fakeResponse();

    await deliver(webhookRequest({ event: 'charge.completed', data: { id: '4815162' } }), res);

    expect(confirmFlutterwavePayment).toHaveBeenCalledWith({ transactionId: '4815162' });
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('replies 200 to a signed event it does not act on, without verifying anything', async () => {
    const res = fakeResponse();

    await deliver(webhookRequest({ event: 'transfer.completed', data: { id: 99 } }), res);

    expect(confirmFlutterwavePayment).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('replies 200 to a repeated delivery for an order already processed', async () => {
    const res = fakeResponse();
    confirmFlutterwavePayment.mockResolvedValue({ paymentStatus: 'paid' });

    await deliver(webhookRequest(CHARGE_COMPLETED), res);
    await deliver(webhookRequest(CHARGE_COMPLETED), res);

    expect(res.status).toHaveBeenNthCalledWith(2, 200);
  });

  it.each([
    ['a missing', {}],
    ['a wrong', { 'verif-hash': 'not-the-secret' }],
    ['an empty', { 'verif-hash': '' }],
  ])('rejects %s verif-hash with 401 and processes nothing', async (_label, headers) => {
    const res = fakeResponse();

    await expectStatus(deliver(webhookRequest(CHARGE_COMPLETED, headers), res), 401);
    expect(confirmFlutterwavePayment).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('checks the signature before looking at the body', async () => {
    await expectStatus(
      deliver(webhookRequest('not json', { 'verif-hash': 'wrong' }), fakeResponse()),
      401,
    );
  });

  it.each([
    ['a body without an event', { data: { id: 1 } }],
    ['a non-numeric transaction ID', { event: 'charge.completed', data: { id: 'abc' } }],
    ['a negative transaction ID', { event: 'charge.completed', data: { id: -5 } }],
    ['a body that is not an object', 'charge.completed'],
  ])('rejects a signed delivery with %s with 400', async (_label, body) => {
    const res = fakeResponse();

    await expectStatus(deliver(webhookRequest(body), res), 400);
    expect(confirmFlutterwavePayment).not.toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('passes on 502 when Flutterwave cannot verify the payment, so the delivery is retried', async () => {
    const res = fakeResponse();
    confirmFlutterwavePayment.mockRejectedValue(
      new HttpError(502, 'The payment provider is unavailable.'),
    );

    await expectStatus(deliver(webhookRequest(CHARGE_COMPLETED), res), 502);
    expect(res.status).not.toHaveBeenCalled();
  });
});
