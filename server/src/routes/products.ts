import { Router } from 'express';

import { productListQuerySchema } from '@kicks/shared';

import { listProducts } from '../controllers/products-controller.js';
import { validateQuery } from '../middleware/validate-query.js';

/** Public product routes (docs/api.md): no authentication. */
export const productsRouter = Router();

productsRouter.get('/', validateQuery(productListQuerySchema), listProducts);
