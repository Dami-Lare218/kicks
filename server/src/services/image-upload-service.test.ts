import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { HttpError } from '../lib/http-error.js';

// Cloudinary is mocked: no test ever reaches Cloudinary or uses its storage.
const config = jest.fn<(options: Record<string, unknown>) => void>();
const upload =
  jest.fn<(file: string, options: Record<string, unknown>) => Promise<Record<string, unknown>>>();

jest.unstable_mockModule('cloudinary', () => ({ v2: { config, uploader: { upload } } }));

// Load the code under test only after its dependencies are mocked.
const { uploadProductImage, UPLOAD_FAILED, UPLOAD_NOT_CONFIGURED, UPLOAD_REJECTED } =
  await import('./image-upload-service.js');

/** Test-only dummy values: never a real Cloudinary account. */
const CLOUD = 'kicks-test-cloud';
const SECRET = 'test-only-dummy-secret';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
const SECURE_URL = `https://res.cloudinary.com/${CLOUD}/image/upload/v1734000000/kicks/products/q1w2e3.jpg`;

function cloudinaryAnswer(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    public_id: 'kicks/products/q1w2e3',
    version: 1734000000,
    signature: 'response-signature',
    width: 1200,
    height: 900,
    format: 'jpg',
    resource_type: 'image',
    bytes: 245_000,
    type: 'upload',
    url: `http://res.cloudinary.com/${CLOUD}/image/upload/v1734000000/kicks/products/q1w2e3.jpg`,
    secure_url: SECURE_URL,
    api_key: '000000000000000',
    ...overrides,
  };
}

async function failureOf(promise: Promise<unknown>): Promise<HttpError> {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(HttpError);
  return error as HttpError;
}

/** Re-created per test: the Jest config restores spies before each test. */
let consoleError: jest.Spied<typeof console.error>;

beforeEach(() => {
  process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
  process.env.CLOUDINARY_API_KEY = '000000000000000';
  process.env.CLOUDINARY_API_SECRET = SECRET;
  delete process.env.CLOUDINARY_FOLDER;
  config.mockReset();
  upload.mockReset();
  upload.mockResolvedValue(cloudinaryAnswer());
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  delete process.env.CLOUDINARY_CLOUD_NAME;
  delete process.env.CLOUDINARY_API_KEY;
  delete process.env.CLOUDINARY_API_SECRET;
});

describe('uploadProductImage', () => {
  it('uploads to the store folder with Cloudinary format checks and no overwrite', async () => {
    await uploadProductImage({ buffer: JPEG, format: 'jpg' });

    expect(upload).toHaveBeenCalledTimes(1);
    const [file, options] = upload.mock.calls[0] ?? [];
    expect(file).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
    expect(options).toEqual({
      folder: 'kicks/products',
      resource_type: 'image',
      type: 'upload',
      allowed_formats: ['jpg', 'png', 'webp'],
      use_filename: false,
      unique_filename: true,
      overwrite: false,
    });
  });

  it('labels the data with the detected type, not a declared one', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    upload.mockResolvedValue(
      cloudinaryAnswer({ format: 'png', secure_url: SECURE_URL.replace('.jpg', '.png') }),
    );

    await uploadProductImage({ buffer: png, format: 'png' });

    expect(upload.mock.calls[0]?.[0]).toMatch(/^data:image\/png;base64,/);
  });

  it('returns the URL and public asset facts only, never a credential or signature', async () => {
    const result = await uploadProductImage({ buffer: JPEG, format: 'jpg' });

    expect(result).toEqual({
      url: SECURE_URL,
      publicId: 'kicks/products/q1w2e3',
      format: 'jpg',
      width: 1200,
      height: 900,
      bytes: 245_000,
    });
    const text = JSON.stringify(result);
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain('000000000000000');
    expect(text).not.toContain('response-signature');
  });

  it('configures the SDK with HTTPS before uploading', async () => {
    // New credentials, so the SDK is configured again in this test.
    process.env.CLOUDINARY_API_SECRET = 'another-test-only-secret';

    await uploadProductImage({ buffer: JPEG, format: 'jpg' });

    expect(config).toHaveBeenCalledWith(
      expect.objectContaining({ cloud_name: CLOUD, secure: true }),
    );
  });

  it('uses a configured folder', async () => {
    process.env.CLOUDINARY_FOLDER = 'shop/shoes';
    upload.mockResolvedValue(
      cloudinaryAnswer({ secure_url: SECURE_URL.replace('kicks/products', 'shop/shoes') }),
    );

    const result = await uploadProductImage({ buffer: JPEG, format: 'jpg' });

    expect(upload.mock.calls[0]?.[1]).toMatchObject({ folder: 'shop/shoes' });
    expect(result.url).toContain('/shop/shoes/');
  });

  it.each(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'])(
    'answers 503 without calling Cloudinary when %s is missing',
    async (name) => {
      process.env[name] = '';

      const error = await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }));

      expect(error).toMatchObject({ status: 503, message: UPLOAD_NOT_CONFIGURED });
      expect(upload).not.toHaveBeenCalled();
    },
  );

  it('answers 502 when Cloudinary is unavailable, logging no secret', async () => {
    upload.mockRejectedValue({
      message: 'Server returned unexpected status code - 500',
      http_code: 500,
      name: 'Error',
    });

    const error = await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }));

    expect(error).toMatchObject({ status: 502, message: UPLOAD_FAILED });
    expect(consoleError).toHaveBeenCalledWith('[images] Cloudinary upload failed', {
      httpCode: 500,
      name: 'Error',
      message: 'Server returned unexpected status code - 500',
    });
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(SECRET);
  });

  it('answers 502 on a network error or timeout', async () => {
    upload.mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.cloudinary.com'));

    expect(await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }))).toMatchObject({
      status: 502,
    });
  });

  it('answers 502 on bad credentials, without saying which value is wrong', async () => {
    upload.mockRejectedValue({
      message: 'Invalid Signature 0a1b2c',
      http_code: 401,
      name: 'Error',
    });

    const error = await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }));

    expect(error.status).toBe(502);
    expect(error.message).toBe(UPLOAD_FAILED);
  });

  it('answers 400 on the image field when Cloudinary refuses the file itself', async () => {
    upload.mockRejectedValue({
      message: 'Image file format pdf not allowed',
      http_code: 400,
      name: 'Error',
    });

    const error = await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }));

    expect(error).toMatchObject({
      status: 400,
      message: 'Validation failed',
      fieldErrors: { image: [UPLOAD_REJECTED] },
    });
  });

  it.each([
    ['a format outside the allowed list', { format: 'gif' }],
    ['a non-image resource', { resource_type: 'raw' }],
    [
      'a URL in another folder',
      { secure_url: `https://res.cloudinary.com/${CLOUD}/image/upload/v1/other/q1w2e3.jpg` },
    ],
    [
      'a URL in another cloud',
      { secure_url: 'https://res.cloudinary.com/other/image/upload/v1/kicks/products/q1w2e3.jpg' },
    ],
    ['a plain HTTP URL', { secure_url: SECURE_URL.replace('https:', 'http:') }],
  ])('answers 502 when Cloudinary returns %s', async (_name, overrides) => {
    upload.mockResolvedValue(cloudinaryAnswer(overrides));

    expect(await failureOf(uploadProductImage({ buffer: JPEG, format: 'jpg' }))).toMatchObject({
      status: 502,
      message: UPLOAD_FAILED,
    });
  });
});
