import type { Request, Response } from 'express';

import type {
  AddCartItemInput,
  ApiSuccess,
  CartResult,
  PublicUser,
  UpdateCartItemInput,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import {
  addItem,
  getCart as getCartService,
  removeItem,
  updateItemQuantity,
} from '../services/cart-service.js';

type CartItemParams = { productId: string; size: string };

/** The signed-in user set by `requireAuth`: the only source of the cart's owner. */
function currentUser(req: Request<unknown, unknown, unknown>): PublicUser {
  if (!req.user) {
    throw new HttpError(401, 'Please log in to continue');
  }
  return req.user;
}

/** GET /api/cart — the signed-in user's cart. */
export async function getCart(req: Request, res: Response<ApiSuccess<CartResult>>): Promise<void> {
  const cart = await getCartService(currentUser(req).id);
  res.status(200).json({ success: true, data: { cart } });
}

/** POST /api/cart/items — the body was validated by `validateBody(addCartItemSchema)`. */
export async function addCartItem(
  req: Request<unknown, unknown, AddCartItemInput>,
  res: Response<ApiSuccess<CartResult>>,
): Promise<void> {
  const cart = await addItem(currentUser(req).id, req.body);
  res.status(200).json({ success: true, data: { cart } });
}

/** PATCH /api/cart/items/:productId/:size — the body was validated by `validateBody(updateCartItemSchema)`. */
export async function updateCartItem(
  req: Request<CartItemParams, unknown, UpdateCartItemInput>,
  res: Response<ApiSuccess<CartResult>>,
): Promise<void> {
  const cart = await updateItemQuantity(currentUser(req).id, req.params, req.body.quantity);
  res.status(200).json({ success: true, data: { cart } });
}

/** DELETE /api/cart/items/:productId/:size */
export async function removeCartItem(
  req: Request<CartItemParams>,
  res: Response<ApiSuccess<CartResult>>,
): Promise<void> {
  const cart = await removeItem(currentUser(req).id, req.params);
  res.status(200).json({ success: true, data: { cart } });
}
