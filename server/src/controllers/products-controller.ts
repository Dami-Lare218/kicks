import type { Request, Response } from 'express';

import type { ApiSuccess, ProductListQuery, ProductListResult } from '@kicks/shared';

import { listProducts as listProductsService } from '../services/product-service.js';

/** GET /api/products — public catalogue. The query was validated by `validateQuery`. */
export async function listProducts(
  _req: Request,
  res: Response<ApiSuccess<ProductListResult>, { query: ProductListQuery }>,
): Promise<void> {
  const products = await listProductsService(res.locals.query);
  res.status(200).json({ success: true, data: { products } });
}
