import { v2 as cloudinary } from 'cloudinary';

import {
  PRODUCT_IMAGE_FORMATS,
  type ProductImageFormat,
  type ProductImageUploadResult,
} from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { IMAGE_MIME_TYPES } from '../lib/image-signature.js';
import type { ValidatedImage } from '../middleware/upload-image.js';
import {
  configureCloudinary,
  getCloudinaryUploadConfig,
  isOwnCloudinaryImageUrl,
} from './cloudinary-config.js';

export const UPLOAD_NOT_CONFIGURED = 'Image upload is not configured';
export const UPLOAD_FAILED = "We couldn't upload that photo. Please try again.";
export const UPLOAD_REJECTED = "That photo couldn't be processed. Choose a different photo.";

/** Cloudinary answers 400 when it refuses the file itself (format, corrupt data). */
const CLOUDINARY_BAD_FILE = 400;

/** The part of a Cloudinary failure that is safe to log: never the request or the config. */
interface CloudinaryFailure {
  httpCode: number | null;
  name: string;
  message: string;
}

function describeFailure(error: unknown): CloudinaryFailure {
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    return {
      httpCode: typeof record.http_code === 'number' ? record.http_code : null,
      name: typeof record.name === 'string' ? record.name : 'Error',
      message: typeof record.message === 'string' ? record.message : 'Unknown error',
    };
  }
  return { httpCode: null, name: 'Error', message: 'Unknown error' };
}

function isProductImageFormat(format: unknown): format is ProductImageFormat {
  return (PRODUCT_IMAGE_FORMATS as readonly unknown[]).includes(format);
}

/**
 * Uploads a checked photo to this store's Cloudinary folder (plans/feat/
 * admin-products.md, Phase 3). Cloudinary verifies the format again
 * (`allowed_formats`), names the file itself (never the client's file name) and
 * never overwrites an asset. Its answer is checked too: the format and the
 * delivery URL must be ours. Nothing is ever deleted here: product photos may
 * still be used by past orders.
 */
export async function uploadProductImage(image: ValidatedImage): Promise<ProductImageUploadResult> {
  const config = getCloudinaryUploadConfig();
  if (!config) {
    throw new HttpError(503, UPLOAD_NOT_CONFIGURED);
  }
  configureCloudinary(config);

  const dataUri = `data:${IMAGE_MIME_TYPES[image.format]};base64,${image.buffer.toString('base64')}`;

  let response: Awaited<ReturnType<typeof cloudinary.uploader.upload>>;
  try {
    response = await cloudinary.uploader.upload(dataUri, {
      folder: config.folder,
      resource_type: 'image',
      type: 'upload',
      allowed_formats: [...PRODUCT_IMAGE_FORMATS],
      use_filename: false,
      unique_filename: true,
      overwrite: false,
    });
  } catch (error) {
    const failure = describeFailure(error);
    console.error('[images] Cloudinary upload failed', failure);
    if (failure.httpCode === CLOUDINARY_BAD_FILE) {
      throw new HttpError(400, 'Validation failed', { image: [UPLOAD_REJECTED] });
    }
    throw new HttpError(502, UPLOAD_FAILED);
  }

  const delivery = { cloudName: config.cloudName, folder: config.folder };
  if (
    !isProductImageFormat(response.format) ||
    response.resource_type !== 'image' ||
    !isOwnCloudinaryImageUrl(response.secure_url, delivery)
  ) {
    console.error('[images] Cloudinary returned an unexpected asset', {
      format: response.format,
      resourceType: response.resource_type,
      publicId: response.public_id,
    });
    throw new HttpError(502, UPLOAD_FAILED);
  }

  return {
    url: response.secure_url,
    publicId: response.public_id,
    format: response.format,
    width: response.width,
    height: response.height,
    bytes: response.bytes,
  };
}
