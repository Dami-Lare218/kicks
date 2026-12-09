import { Router } from 'express';

import { flutterwaveWebhook } from '../controllers/payments-controller.js';

/** Payment provider callbacks. Public, but every request's signature is checked first. */
export const paymentsRouter = Router();

paymentsRouter.post('/flutterwave/webhook', flutterwaveWebhook);
