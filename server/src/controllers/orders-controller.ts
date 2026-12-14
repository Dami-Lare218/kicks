import type { Request, Response } from 'express';

import type {
  ApiSuccess,
  OrderListResult,
  OrderResult,
  PlaceOrderInput,
  PlaceOrderResult,
  PublicUser,
  VerifyPaymentInput,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import {
  getOrderForUser,
  listOrdersForUser,
  placeOrder as placeOrderService,
  verifyOrderPayment,
} from '../services/order-service.js';

type OrderParams = { orderId: string };

/** The signed-in user set by `requireAuth`: the only source of the order's owner. */
function currentUser(req: Request<unknown, unknown, unknown>): PublicUser {
  if (!req.user) {
    throw new HttpError(401, 'Please log in to continue');
  }
  return req.user;
}

/**
 * POST /api/orders — the body was validated by `validateBody(placeOrderSchema)`.
 * `201` for a new order; `200` when the same checkout key was already placed.
 */
export async function placeOrder(
  req: Request<unknown, unknown, PlaceOrderInput>,
  res: Response<ApiSuccess<PlaceOrderResult>>,
): Promise<void> {
  const { result, created } = await placeOrderService(currentUser(req), req.body);
  res.status(created ? 201 : 200).json({ success: true, data: result });
}

/** GET /api/orders — the signed-in customer's placed orders, newest first. */
export async function listOrders(
  req: Request,
  res: Response<ApiSuccess<OrderListResult>>,
): Promise<void> {
  const orders = await listOrdersForUser(currentUser(req).id);
  res.status(200).json({ success: true, data: { orders } });
}

/** GET /api/orders/:orderId — one of the signed-in customer's orders. */
export async function getOrder(
  req: Request<OrderParams>,
  res: Response<ApiSuccess<OrderResult>>,
): Promise<void> {
  const order = await getOrderForUser(currentUser(req).id, req.params.orderId);
  res.status(200).json({ success: true, data: { order } });
}

/** POST /api/orders/:orderId/payment/verify — the body was validated by `validateBody(verifyPaymentSchema)`. */
export async function verifyPayment(
  req: Request<OrderParams, unknown, VerifyPaymentInput>,
  res: Response<ApiSuccess<OrderResult>>,
): Promise<void> {
  const order = await verifyOrderPayment(currentUser(req).id, req.params.orderId, req.body);
  res.status(200).json({ success: true, data: { order } });
}
