import type { Request, Response } from 'express';

import type { ApiSuccess, ProductImageUploadResult } from '@kicks/shared';

import type { ValidatedImage } from '../middleware/upload-image.js';
import { uploadProductImage as uploadProductImageService } from '../services/image-upload-service.js';

/**
 * POST /api/admin/product-images — uploads one product photo to Cloudinary.
 * The admin guard, the upload rate limit and every file check ran before this
 * (`uploadImage` leaves the checked photo in `res.locals.image`).
 */
export async function uploadProductImage(
  _req: Request,
  res: Response<ApiSuccess<ProductImageUploadResult>, { image: ValidatedImage }>,
): Promise<void> {
  const result = await uploadProductImageService(res.locals.image);
  res.status(201).json({ success: true, data: result });
}
