import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

/**
 * True when a Flutterwave webhook's `verif-hash` header equals the secret hash
 * set in the dashboard. Flutterwave sends the secret itself (not an HMAC), so
 * the check is a constant-time comparison. Both values are hashed first, so the
 * buffers always have equal length and the header's length leaks nothing.
 */
export function isValidFlutterwaveSignature(header: string | undefined, secret: string): boolean {
  if (!header || !secret) {
    return false;
  }
  return timingSafeEqual(digest(header), digest(secret));
}
