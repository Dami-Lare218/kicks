import type { ProductImageFormat } from '@kicks/shared';

/**
 * Detects a photo's real format from its first bytes (its file signature), so
 * a renamed file, such as a PDF called `shoe.jpg`, is never treated as a photo
 * whatever its name or declared type says.
 */

const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const RIFF = [0x52, 0x49, 0x46, 0x46]; // "RIFF"
const WEBP = [0x57, 0x45, 0x42, 0x50]; // "WEBP"
const WEBP_TAG_OFFSET = 8;

/** The MIME type the server accepts for each format. */
export const IMAGE_MIME_TYPES: Readonly<Record<ProductImageFormat, string>> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function startsWithAt(bytes: Uint8Array, signature: number[], offset = 0): boolean {
  if (bytes.length < offset + signature.length) {
    return false;
  }
  return signature.every((byte, index) => bytes[offset + index] === byte);
}

/** The format the bytes really are, or null for anything but JPEG, PNG or WebP. */
export function detectImageFormat(bytes: Uint8Array): ProductImageFormat | null {
  if (startsWithAt(bytes, JPEG_SIGNATURE)) {
    return 'jpg';
  }
  if (startsWithAt(bytes, PNG_SIGNATURE)) {
    return 'png';
  }
  if (startsWithAt(bytes, RIFF) && startsWithAt(bytes, WEBP, WEBP_TAG_OFFSET)) {
    return 'webp';
  }
  return null;
}

/** True for a declared MIME type the server accepts. */
export function isAllowedImageMimeType(mimeType: string): boolean {
  return Object.values(IMAGE_MIME_TYPES).includes(mimeType.toLowerCase());
}
