import type { NextFunction, Request, RequestHandler, Response } from 'express';
import multer from 'multer';

import { MAX_PRODUCT_IMAGE_BYTES, type ProductImageFormat } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { detectImageFormat, isAllowedImageMimeType } from '../lib/image-signature.js';

/** The multipart field the photo must be sent in. */
export const IMAGE_FIELD = 'image';

export const IMAGE_TOO_LARGE = 'Photos must be 5 MB or smaller';
export const IMAGE_WRONG_TYPE = 'Choose a JPEG, PNG or WebP photo';
export const IMAGE_MISSING = 'Choose a photo to upload';
export const IMAGE_ONE_ONLY = 'Upload one photo at a time';
export const IMAGE_UNREADABLE = "We couldn't read that upload. Please try again.";

/** A photo that passed every server check, ready for Cloudinary. */
export interface ValidatedImage {
  buffer: Buffer;
  /** Detected from the file's bytes, not from its name or declared type. */
  format: ProductImageFormat;
}

function imageError(message: string): HttpError {
  return new HttpError(400, 'Validation failed', { [IMAGE_FIELD]: [message] });
}

/**
 * Memory storage (the file never touches disk) with hard limits: one file of
 * at most 5 MB, no other fields and no other parts. A declared type other than
 * JPEG, PNG or WebP is refused before the file is buffered.
 */
const parseSingleImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PRODUCT_IMAGE_BYTES, files: 1, fields: 0, parts: 1 },
  fileFilter(_req, file, callback) {
    if (!isAllowedImageMimeType(file.mimetype)) {
      callback(imageError(IMAGE_WRONG_TYPE));
      return;
    }
    callback(null, true);
  },
}).single(IMAGE_FIELD);

function toUploadError(error: unknown): HttpError {
  if (error instanceof HttpError) {
    return error;
  }
  if (error instanceof multer.MulterError) {
    // Never echo `error.field` or `error.filename`: they come from the client.
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        return imageError(IMAGE_TOO_LARGE);
      case 'LIMIT_FILE_COUNT':
      case 'LIMIT_UNEXPECTED_FILE':
      case 'LIMIT_FIELD_COUNT':
      case 'LIMIT_PART_COUNT':
        return imageError(IMAGE_ONE_ONLY);
      default:
        return imageError(IMAGE_UNREADABLE);
    }
  }
  // A malformed multipart body (for example a truncated upload).
  return imageError(IMAGE_UNREADABLE);
}

/**
 * Parses and checks an admin photo upload (plans/feat/admin-products.md,
 * Phase 3). In order: size and count limits, the declared MIME type, then the
 * file's real signature, so a renamed non-image is refused even when its name
 * and declared type claim to be a photo. Every failure is a `400` with an
 * `image` field error. The checked photo is left in `res.locals.image`.
 */
export const uploadImage: RequestHandler = function uploadImage(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  parseSingleImage(req, res, (error: unknown) => {
    if (error) {
      next(toUploadError(error));
      return;
    }

    const file = req.file;
    if (!file || file.size === 0) {
      next(imageError(IMAGE_MISSING));
      return;
    }

    const format = detectImageFormat(file.buffer);
    if (!format) {
      next(imageError(IMAGE_WRONG_TYPE));
      return;
    }

    const image: ValidatedImage = { buffer: file.buffer, format };
    res.locals.image = image;
    next();
  });
};
