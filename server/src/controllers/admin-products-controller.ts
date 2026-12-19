import type { Request, Response } from 'express';

import type {
  AdminProductCreateInput,
  AdminProductListQuery,
  AdminProductListResult,
  AdminProductResult,
  AdminProductUpdateInput,
  ApiSuccess,
} from '@kicks/shared';

import {
  archiveProduct as archiveProductService,
  createProduct as createProductService,
  getAdminProduct,
  listAdminProducts,
  restoreProduct as restoreProductService,
  updateProduct as updateProductService,
} from '../services/admin-product-service.js';

/**
 * Admin product routes (docs/api.md). `requireAuth` and `requireAdmin` run on
 * the whole admin router, and bodies and queries were validated at the route.
 */

type ProductParams = { productId: string };

/** GET /api/admin/products — the admin table, filtered by status. */
export async function listProducts(
  _req: Request,
  res: Response<ApiSuccess<AdminProductListResult>, { query: AdminProductListQuery }>,
): Promise<void> {
  const products = await listAdminProducts(res.locals.query);
  res.status(200).json({ success: true, data: { products } });
}

/** GET /api/admin/products/:productId — one product with stock counts and holds. */
export async function getProduct(
  req: Request<ProductParams>,
  res: Response<ApiSuccess<AdminProductResult>>,
): Promise<void> {
  const product = await getAdminProduct(req.params.productId);
  res.status(200).json({ success: true, data: { product } });
}

/** POST /api/admin/products — creates a product. */
export async function createProduct(
  req: Request<Record<string, string>, unknown, AdminProductCreateInput>,
  res: Response<ApiSuccess<AdminProductResult>>,
): Promise<void> {
  const product = await createProductService(req.body);
  res.status(201).json({ success: true, data: { product } });
}

/** PUT /api/admin/products/:productId — an atomic compare-and-set edit (409 on a conflict). */
export async function updateProduct(
  req: Request<ProductParams, unknown, AdminProductUpdateInput>,
  res: Response<ApiSuccess<AdminProductResult>>,
): Promise<void> {
  const product = await updateProductService(req.params.productId, req.body);
  res.status(200).json({ success: true, data: { product } });
}

/** POST /api/admin/products/:productId/archive */
export async function archiveProduct(
  req: Request<ProductParams>,
  res: Response<ApiSuccess<AdminProductResult>>,
): Promise<void> {
  const product = await archiveProductService(req.params.productId);
  res.status(200).json({ success: true, data: { product } });
}

/** POST /api/admin/products/:productId/restore */
export async function restoreProduct(
  req: Request<ProductParams>,
  res: Response<ApiSuccess<AdminProductResult>>,
): Promise<void> {
  const product = await restoreProductService(req.params.productId);
  res.status(200).json({ success: true, data: { product } });
}
