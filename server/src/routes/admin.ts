import { Router } from 'express';

import {
  adminProductCreateSchema,
  adminProductListQuerySchema,
  adminProductUpdateSchema,
} from '@kicks/shared';

import { uploadProductImage } from '../controllers/admin-images-controller.js';
import {
  archiveProduct,
  createProduct,
  getProduct,
  listProducts,
  restoreProduct,
  updateProduct,
} from '../controllers/admin-products-controller.js';
import { requireAdmin } from '../middleware/require-admin.js';
import { requireAuth } from '../middleware/require-auth.js';
import { uploadImage } from '../middleware/upload-image.js';
import { uploadRateLimit } from '../middleware/upload-rate-limit.js';
import { validateBody } from '../middleware/validate-body.js';
import { validateQuery } from '../middleware/validate-query.js';

/**
 * Admin routes (docs/admin.md), mounted at `/api/admin`. Authorization is on
 * the router itself, before every route: a valid token (401 otherwise) and the
 * admin role from the database (403 otherwise). A route added here later is
 * protected without any extra step.
 */
export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

/** Admin forms show each error beside its own field, including variant rows. */
const nested = { nestedFieldErrors: true };

adminRouter.get('/products', validateQuery(adminProductListQuerySchema), listProducts);
adminRouter.post('/products', validateBody(adminProductCreateSchema, nested), createProduct);
adminRouter.get('/products/:productId', getProduct);
adminRouter.put(
  '/products/:productId',
  validateBody(adminProductUpdateSchema, nested),
  updateProduct,
);
adminRouter.post('/products/:productId/archive', archiveProduct);
adminRouter.post('/products/:productId/restore', restoreProduct);

/**
 * One product photo, sent as multipart field `image`. Rate limited per IP,
 * then size, declared type and real file signature are checked before anything
 * is sent to Cloudinary (plans/feat/admin-products.md, Phase 3).
 */
adminRouter.post('/product-images', uploadRateLimit, uploadImage, uploadProductImage);
