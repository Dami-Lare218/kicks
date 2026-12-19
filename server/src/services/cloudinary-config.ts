import { v2 as cloudinary } from 'cloudinary';

/**
 * Cloudinary settings (plans/feat/admin-products.md, Phase 3). All values live
 * in the server environment only, never with a `VITE_` prefix. The API secret
 * is passed to the Cloudinary SDK and nowhere else: it is never logged, never
 * returned, and never part of an error message (messages name variables only).
 */

export const DEFAULT_CLOUDINARY_FOLDER = 'kicks/products';

/** Folder segments: letters, digits, `_` and `-`, separated by `/`. */
const FOLDER_PATTERN = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/;
/** Cloudinary cloud names: letters, digits, `_` and `-`. */
const CLOUD_NAME_PATTERN = /^[A-Za-z0-9_-]+$/;

/** What is needed to build and check delivery URLs. Holds no credential. */
export interface CloudinaryDelivery {
  cloudName: string;
  folder: string;
}

/** Everything needed to upload. */
export interface CloudinaryUploadConfig extends CloudinaryDelivery {
  apiKey: string;
  /** Server-only. Never logged, never sent to the client. */
  apiSecret: string;
}

function read(env: NodeJS.ProcessEnv, name: string): string {
  return env[name]?.trim() ?? '';
}

/**
 * The upload folder, without leading or trailing slashes. Throws, naming only
 * the variable, when it holds anything but simple path segments.
 */
export function readCloudinaryFolder(env: NodeJS.ProcessEnv = process.env): string {
  const folder = read(env, 'CLOUDINARY_FOLDER').replace(/^\/+|\/+$/g, '');
  if (!folder) {
    return DEFAULT_CLOUDINARY_FOLDER;
  }
  if (!FOLDER_PATTERN.test(folder)) {
    throw new Error(
      'CLOUDINARY_FOLDER may only contain letters, digits, "_", "-" and "/" between folders.',
    );
  }
  return folder;
}

/**
 * The cloud and folder product photos must come from, or null when no cloud
 * name is set (then no Cloudinary URL is accepted on a product).
 */
export function getCloudinaryDelivery(
  env: NodeJS.ProcessEnv = process.env,
): CloudinaryDelivery | null {
  const cloudName = read(env, 'CLOUDINARY_CLOUD_NAME');
  if (!cloudName) {
    return null;
  }
  if (!CLOUD_NAME_PATTERN.test(cloudName)) {
    throw new Error('CLOUDINARY_CLOUD_NAME may only contain letters, digits, "_" and "-".');
  }
  return { cloudName, folder: readCloudinaryFolder(env) };
}

/**
 * The full upload configuration, or null when any of the cloud name, API key
 * or API secret is missing. The upload route then answers 503 and the rest of
 * the API keeps working.
 */
export function getCloudinaryUploadConfig(
  env: NodeJS.ProcessEnv = process.env,
): CloudinaryUploadConfig | null {
  const delivery = getCloudinaryDelivery(env);
  const apiKey = read(env, 'CLOUDINARY_API_KEY');
  const apiSecret = read(env, 'CLOUDINARY_API_SECRET');
  if (!delivery || !apiKey || !apiSecret) {
    return null;
  }
  return { ...delivery, apiKey, apiSecret };
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * True for an HTTPS delivery URL of an image directly in this store's cloud
 * and upload folder, with an optional version segment, for example
 * `https://res.cloudinary.com/<cloud>/image/upload/v1700000000/kicks/products/abc.jpg`.
 */
export function isOwnCloudinaryImageUrl(url: string, delivery: CloudinaryDelivery): boolean {
  const pattern = new RegExp(
    `^https://res\\.cloudinary\\.com/${escapeRegExp(delivery.cloudName)}/image/upload/(?:v\\d+/)?${escapeRegExp(delivery.folder)}/[A-Za-z0-9_\\-.]+$`,
  );
  return pattern.test(url);
}

/** Settings last passed to the SDK, so it is configured once per change. */
let configuredWith: CloudinaryUploadConfig | null = null;

/** Passes the credentials to the Cloudinary SDK (HTTPS URLs only). */
export function configureCloudinary(config: CloudinaryUploadConfig): void {
  if (
    configuredWith &&
    configuredWith.cloudName === config.cloudName &&
    configuredWith.apiKey === config.apiKey &&
    configuredWith.apiSecret === config.apiSecret
  ) {
    return;
  }
  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: true,
  });
  configuredWith = config;
}
