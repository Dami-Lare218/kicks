import { Router } from 'express';

import { addCartItemSchema, updateCartItemSchema } from '@kicks/shared';

import {
  addCartItem,
  getCart,
  removeCartItem,
  updateCartItem,
} from '../controllers/cart-controller.js';
import { requireAuth } from '../middleware/require-auth.js';
import { validateBody } from '../middleware/validate-body.js';

/** Customer cart routes (docs/api.md): every route needs a signed-in user. */
export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get('/', getCart);
cartRouter.post('/items', validateBody(addCartItemSchema), addCartItem);
cartRouter.patch('/items/:productId/:size', validateBody(updateCartItemSchema), updateCartItem);
cartRouter.delete('/items/:productId/:size', removeCartItem);
