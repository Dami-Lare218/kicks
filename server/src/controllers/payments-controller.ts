import type { Request, Response } from 'express';

import { flutterwaveWebhookSchema, type ApiSuccess } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { confirmFlutterwavePayment } from '../services/order-service.js';
import { getFlutterwaveConfig } from '../services/payment-config.js';
import { isValidFlutterwaveSignature } from '../services/webhook-signature.js';

const CHARGE_COMPLETED = 'charge.completed';

/**
 * POST /api/payments/flutterwave/webhook — public. The `verif-hash` header is
 * checked first; a missing or wrong one gets `401` and nothing is processed.
 * The body is only a pointer: the transaction is re-verified with Flutterwave.
 * Responses (plans/feat/checkout.md, A1): `200` once processed, including
 * ignored events and orders already processed; `400` for a signed but malformed
 * payload; `502` when Flutterwave's verify API is temporarily unavailable, so
 * Flutterwave retries. This deliberately differs from "always 200".
 */
export async function flutterwaveWebhook(
  req: Request,
  res: Response<ApiSuccess<{ received: true }>>,
): Promise<void> {
  const { webhookSecretHash } = getFlutterwaveConfig();
  if (!isValidFlutterwaveSignature(req.get('verif-hash'), webhookSecretHash)) {
    throw new HttpError(401, 'Invalid signature');
  }

  const parsed = flutterwaveWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new HttpError(400, 'Invalid webhook payload');
  }

  const { event, data } = parsed.data;
  if (event === CHARGE_COMPLETED && data?.id !== undefined) {
    await confirmFlutterwavePayment({ transactionId: String(data.id) });
  }

  res.status(200).json({ success: true, data: { received: true } });
}
