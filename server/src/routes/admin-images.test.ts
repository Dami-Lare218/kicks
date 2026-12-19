import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import express from 'express';

import type { PublicUser } from '@kicks/shared';

/**
 * HTTP-level tests of `POST /api/admin/product-images`: the real admin guard,
 * rate limit, Multer parsing, file checks, controller and error handler on a
 * local Express server. Only the token check, the user lookup and Cloudinary
 * are mocked, so no test reaches Cloudinary or uses its storage.
 */

const verifyToken = jest.fn<(token: string) => string | null>();
const getUserById = jest.fn<(id: string) => Promise<PublicUser | null>>();
const cloudinaryConfig = jest.fn<(options: Record<string, unknown>) => void>();
const upload =
  jest.fn<(file: string, options: Record<string, unknown>) => Promise<Record<string, unknown>>>();

jest.unstable_mockModule('../services/token-service.js', () => ({ verifyToken }));
jest.unstable_mockModule('../services/auth-service.js', () => ({ getUserById }));
jest.unstable_mockModule('cloudinary', () => ({
  v2: { config: cloudinaryConfig, uploader: { upload } },
}));

// Load the code under test only after its dependencies are mocked.
const { adminRouter } = await import('./admin.js');
const { apiNotFound, errorHandler } = await import('../middleware/error-handler.js');

const CUSTOMER: PublicUser = {
  id: '64b7f0c2a1b2c3d4e5f60001',
  name: 'Ada Obi',
  email: 'ada@example.com',
  role: 'customer',
};
const ADMIN: PublicUser = { ...CUSTOMER, id: '64b7f0c2a1b2c3d4e5f60002', role: 'admin' };
const USERS: Record<string, PublicUser> = { 'customer-token': CUSTOMER, 'admin-token': ADMIN };

/** Test-only dummy values: never a real Cloudinary account. */
const CLOUD = 'kicks-test-cloud';
const API_KEY = '000000000000000';
const API_SECRET = 'test-only-dummy-secret';
const SECURE_URL = `https://res.cloudinary.com/${CLOUD}/image/upload/v1734000000/kicks/products/q1w2e3.jpg`;

const MB = 1024 * 1024;
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
const WEBP = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBPVP8 '),
]);
const PDF = Buffer.from('%PDF-1.7\n1 0 obj << /Type /Catalog >> endobj\n');

const WRONG_TYPE = { image: ['Choose a JPEG, PNG or WebP photo'] };

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  const api = express.Router();
  api.use('/admin', adminRouter);
  api.use(apiNotFound);
  app.use('/api', api);
  app.use(errorHandler);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      resolve();
    });
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
});

/** Re-created per test: the Jest config restores spies before each test. */
let consoleError: jest.Spied<typeof console.error>;

beforeEach(() => {
  process.env.CLOUDINARY_CLOUD_NAME = CLOUD;
  process.env.CLOUDINARY_API_KEY = API_KEY;
  process.env.CLOUDINARY_API_SECRET = API_SECRET;
  delete process.env.CLOUDINARY_FOLDER;
  verifyToken.mockReset();
  verifyToken.mockImplementation((token) => USERS[token]?.id ?? null);
  getUserById.mockReset();
  getUserById.mockImplementation((id) =>
    Promise.resolve(Object.values(USERS).find((user) => user.id === id) ?? null),
  );
  cloudinaryConfig.mockReset();
  upload.mockReset();
  upload.mockImplementation((_file, options) =>
    Promise.resolve({
      public_id: `${String(options.folder)}/q1w2e3`,
      signature: 'response-signature',
      width: 1200,
      height: 900,
      format: 'jpg',
      resource_type: 'image',
      bytes: 245_000,
      secure_url: SECURE_URL,
      api_key: API_KEY,
    }),
  );
  consoleError = jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

interface FilePart {
  field?: string;
  name: string;
  type: string;
  bytes: Uint8Array;
}

interface JsonResponse {
  status: number;
  text: string;
  body: {
    success: boolean;
    data?: Record<string, unknown>;
    error?: string;
    fieldErrors?: Record<string, string[]>;
  };
}

async function postUpload(
  options: {
    token?: string;
    files?: FilePart[];
    fields?: Record<string, string>;
    json?: unknown;
  } = {},
): Promise<JsonResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;

  let body: FormData | string;
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.json);
  } else {
    const form = new FormData();
    for (const [key, value] of Object.entries(options.fields ?? {})) {
      form.append(key, value);
    }
    for (const file of options.files ?? []) {
      form.append(file.field ?? 'image', new Blob([file.bytes], { type: file.type }), file.name);
    }
    body = form;
  }

  const response = await fetch(`${baseUrl}/api/admin/product-images`, {
    method: 'POST',
    headers,
    body,
  });
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as JsonResponse['body'] };
}

function jpeg(overrides: Partial<FilePart> = {}): FilePart {
  return { name: 'ikoyi-low.jpg', type: 'image/jpeg', bytes: JPEG, ...overrides };
}

describe('POST /api/admin/product-images: success', () => {
  it.each([
    ['JPEG', jpeg(), 'image/jpeg'],
    ['PNG', { name: 'shoe.png', type: 'image/png', bytes: PNG }, 'image/png'],
    ['WebP', { name: 'shoe.webp', type: 'image/webp', bytes: WEBP }, 'image/webp'],
  ])('uploads a %s and answers 201 with the URL and asset facts', async (_name, file, mime) => {
    const response = await postUpload({ token: 'admin-token', files: [file] });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      success: true,
      data: {
        url: SECURE_URL,
        publicId: 'kicks/products/q1w2e3',
        format: 'jpg',
        width: 1200,
        height: 900,
        bytes: 245_000,
      },
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload.mock.calls[0]?.[0]).toMatch(new RegExp(`^data:${mime};base64,`));
    expect(upload.mock.calls[0]?.[1]).toMatchObject({
      folder: 'kicks/products',
      allowed_formats: ['jpg', 'png', 'webp'],
      overwrite: false,
      use_filename: false,
    });
  });

  it('accepts a photo of exactly 5 MB', async () => {
    const bytes = Buffer.alloc(5 * MB);
    JPEG.copy(bytes);

    const response = await postUpload({ token: 'admin-token', files: [jpeg({ bytes })] });

    expect(response.status).toBe(201);
  });

  it('never returns or logs a Cloudinary credential or the response signature', async () => {
    const response = await postUpload({ token: 'admin-token', files: [jpeg()] });

    expect(response.text).not.toContain(API_SECRET);
    expect(response.text).not.toContain(API_KEY);
    expect(response.text).not.toContain('response-signature');
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(API_SECRET);
  });

  it('never uses the file name the client sent', async () => {
    await postUpload({
      token: 'admin-token',
      files: [jpeg({ name: '../../etc/passwd.jpg' })],
    });

    const options = upload.mock.calls[0]?.[1] ?? {};
    expect(JSON.stringify(options)).not.toContain('passwd');
    expect(options).not.toHaveProperty('public_id');
    expect(options).not.toHaveProperty('filename_override');
  });
});

describe('POST /api/admin/product-images: authorization', () => {
  it('answers 401 without a token, before reading the file', async () => {
    const response = await postUpload({ files: [jpeg()] });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ success: false, error: 'Please log in to continue' });
    expect(upload).not.toHaveBeenCalled();
  });

  it('answers 401 for an invalid token', async () => {
    const response = await postUpload({ token: 'forged-token', files: [jpeg()] });

    expect(response.status).toBe(401);
    expect(upload).not.toHaveBeenCalled();
  });

  it('answers 403 for a customer, without validating or uploading the file', async () => {
    const response = await postUpload({
      token: 'customer-token',
      files: [{ ...jpeg(), bytes: PDF }],
    });

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ success: false, error: 'You do not have access to this page' });
    expect(response.body).not.toHaveProperty('fieldErrors');
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/product-images: file checks', () => {
  async function expectImageError(
    files: FilePart[],
    fieldErrors: Record<string, string[]>,
    extra: { fields?: Record<string, string> } = {},
  ): Promise<void> {
    const response = await postUpload({ token: 'admin-token', files, ...extra });
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ success: false, error: 'Validation failed', fieldErrors });
    expect(upload).not.toHaveBeenCalled();
  }

  it('refuses a file over 5 MB', async () => {
    const bytes = Buffer.alloc(5 * MB + 1);
    JPEG.copy(bytes);

    await expectImageError([jpeg({ bytes })], { image: ['Photos must be 5 MB or smaller'] });
  });

  it('refuses a 6 MB file', async () => {
    const bytes = Buffer.alloc(6 * MB);
    JPEG.copy(bytes);

    await expectImageError([jpeg({ bytes })], { image: ['Photos must be 5 MB or smaller'] });
  });

  it.each([
    ['a PDF', { name: 'lookbook.pdf', type: 'application/pdf', bytes: PDF }],
    ['a GIF', { name: 'shoe.gif', type: 'image/gif', bytes: Buffer.from('GIF89a') }],
    ['an SVG', { name: 'shoe.svg', type: 'image/svg+xml', bytes: Buffer.from('<svg/>') }],
    ['HTML', { name: 'shoe.html', type: 'text/html', bytes: Buffer.from('<script>') }],
  ])('refuses %s by its declared type', async (_name, file) => {
    await expectImageError([file], WRONG_TYPE);
  });

  it('refuses a PDF renamed to .jpg and declared as image/jpeg (signature check)', async () => {
    await expectImageError([jpeg({ name: 'shoe.jpg', bytes: PDF })], WRONG_TYPE);
  });

  it('refuses an HTML file renamed to .png', async () => {
    await expectImageError(
      [{ name: 'shoe.png', type: 'image/png', bytes: Buffer.from('<!DOCTYPE html><script>') }],
      WRONG_TYPE,
    );
  });

  it('refuses an empty file', async () => {
    await expectImageError([jpeg({ bytes: new Uint8Array(0) })], {
      image: ['Choose a photo to upload'],
    });
  });

  it('refuses a request with no file', async () => {
    await expectImageError([], { image: ['Choose a photo to upload'] });
  });

  it('refuses a JSON body', async () => {
    const response = await postUpload({
      token: 'admin-token',
      json: { url: 'https://evil.test/x.jpg' },
    });

    expect(response.status).toBe(400);
    expect(response.body.fieldErrors).toEqual({ image: ['Choose a photo to upload'] });
    expect(upload).not.toHaveBeenCalled();
  });

  it('refuses two files', async () => {
    await expectImageError([jpeg(), jpeg({ name: 'second.jpg' })], {
      image: ['Upload one photo at a time'],
    });
  });

  it('refuses a file in another field', async () => {
    await expectImageError([jpeg({ field: 'photo' })], { image: ['Upload one photo at a time'] });
  });

  it('refuses extra form fields', async () => {
    await expectImageError(
      [jpeg()],
      { image: ['Upload one photo at a time'] },
      {
        fields: { folder: 'someone-else' },
      },
    );
  });

  it('refuses a truncated multipart body', async () => {
    const response = await fetch(`${baseUrl}/api/admin/product-images`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer admin-token',
        'Content-Type': 'multipart/form-data; boundary=kicks',
      },
      body: '--kicks\r\nContent-Disposition: form-data; name="image"; filename="a.jpg"\r\nContent-Type: image/jpeg\r\n\r\n\xff\xd8\xff',
    });

    expect(response.status).toBe(400);
    expect(upload).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/product-images: Cloudinary', () => {
  it('answers 503 when upload is not configured, without calling Cloudinary', async () => {
    delete process.env.CLOUDINARY_API_SECRET;

    const response = await postUpload({ token: 'admin-token', files: [jpeg()] });

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ success: false, error: 'Image upload is not configured' });
    expect(upload).not.toHaveBeenCalled();
  });

  it('answers 502 when Cloudinary fails, with no provider details, logging no secret', async () => {
    upload.mockRejectedValue({
      message: 'Server returned unexpected status code - 500',
      http_code: 500,
    });

    const response = await postUpload({ token: 'admin-token', files: [jpeg()] });

    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(API_SECRET);
    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(API_KEY);

    expect(response.status).toBe(502);
    expect(response.body).toEqual({
      success: false,
      error: "We couldn't upload that photo. Please try again.",
    });
  });

  it('answers 400 on the image field when Cloudinary refuses the file format', async () => {
    upload.mockRejectedValue({ message: 'Image file format svg not allowed', http_code: 400 });

    const response = await postUpload({ token: 'admin-token', files: [jpeg()] });

    expect(response.status).toBe(400);
    expect(response.body.fieldErrors).toEqual({
      image: ["That photo couldn't be processed. Choose a different photo."],
    });
  });

  it('answers 502 when Cloudinary stores something other than an allowed photo', async () => {
    upload.mockResolvedValue({
      public_id: 'kicks/products/q1w2e3',
      format: 'gif',
      resource_type: 'image',
      width: 1,
      height: 1,
      bytes: 10,
      secure_url: SECURE_URL.replace('.jpg', '.gif'),
    });

    const response = await postUpload({ token: 'admin-token', files: [jpeg()] });

    expect(response.status).toBe(502);
  });
});
