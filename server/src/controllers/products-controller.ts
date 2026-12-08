import type { Request, Response } from 'express';

import type {
  ApiSuccess,
  ProductDetailResult,
  ProductListQuery,
  ProductListResult,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import {
  getProductBySlug,
  listProducts as listProductsService,
} from '../services/product-service.js';

/** GET /api/products — public catalogue. The query was validated by `validateQuery`. */
export async function listProducts(
  _req: Request,
  res: Response<ApiSuccess<ProductListResult>, { query: ProductListQuery }>,
): Promise<void> {
  const products = await listProductsService(res.locals.query);
  res.status(200).json({ success: true, data: { products } });
}

/**
 * GET /api/products/:slug — public product detail. An unknown or malformed slug
 * is a 404; the error handler sends it in the standard failure format.
 */
export async function getProduct(
  req: Request<{ slug: string }>,
  res: Response<ApiSuccess<ProductDetailResult>>,
): Promise<void> {
  const product = await getProductBySlug(req.params.slug);
  if (!product) {
    throw new HttpError(404, 'Product not found');
  }
  res.status(200).json({ success: true, data: { product } });
}
