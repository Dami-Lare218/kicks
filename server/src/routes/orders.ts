import { Router } from 'express';

import { placeOrderSchema, verifyPaymentSchema } from '@kicks/shared';

import {
  getOrder,
  listOrders,
  placeOrder,
  verifyPayment,
} from '../controllers/orders-controller.js';
import { checkoutRateLimit } from '../middleware/checkout-rate-limit.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate-body.js';

/**
 * Customer order routes (docs/api.md): every route needs a signed-in user. A
 * malformed ID, or an order owned by someone else, is `404 'Order not found'`.
 */
export const ordersRouter = Router();

ordersRouter.use(requireAuth);

ordersRouter.get('/', listOrders);
ordersRouter.post('/', checkoutRateLimit, validateBody(placeOrderSchema), placeOrder);
ordersRouter.get('/:orderId', getOrder);
ordersRouter.post(
  '/:orderId/payment/verify',
  checkoutRateLimit,
  validateBody(verifyPaymentSchema),
  verifyPayment,
);
