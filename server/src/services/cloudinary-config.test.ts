import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const config = jest.fn<(options: Record<string, unknown>) => void>();

jest.unstable_mockModule('cloudinary', () => ({ v2: { config } }));

// Load the code under test only after its dependencies are mocked.
const {
  configureCloudinary,
  DEFAULT_CLOUDINARY_FOLDER,
  getCloudinaryDelivery,
  getCloudinaryUploadConfig,
  isOwnCloudinaryImageUrl,
  readCloudinaryFolder,
} = await import('./cloudinary-config.js');

/** Test-only dummy values: never a real Cloudinary account. */
const FULL_ENV = {
  CLOUDINARY_CLOUD_NAME: 'kicks-test-cloud',
  CLOUDINARY_API_KEY: '000000000000000',
  CLOUDINARY_API_SECRET: 'test-only-dummy-secret',
  CLOUDINARY_FOLDER: 'kicks/products',
} as NodeJS.ProcessEnv;

beforeEach(() => {
  config.mockReset();
});

describe('readCloudinaryFolder', () => {
  it('defaults to kicks/products', () => {
    expect(readCloudinaryFolder({})).toBe(DEFAULT_CLOUDINARY_FOLDER);
    expect(readCloudinaryFolder({ CLOUDINARY_FOLDER: '  ' })).toBe('kicks/products');
  });

  it('trims surrounding slashes', () => {
    expect(readCloudinaryFolder({ CLOUDINARY_FOLDER: '/shop/shoes/' })).toBe('shop/shoes');
  });

  it.each(['../secret', 'shop//shoes', 'shop shoes', 'shop/*', 'a/b?c'])(
    'refuses the unsafe folder %p, naming only the variable',
    (folder) => {
      expect(() => readCloudinaryFolder({ CLOUDINARY_FOLDER: folder })).toThrow(
        /^CLOUDINARY_FOLDER may only contain/,
      );
    },
  );
});

describe('getCloudinaryDelivery', () => {
  it('is null without a cloud name', () => {
    expect(getCloudinaryDelivery({})).toBeNull();
  });

  it('needs only the cloud name and folder, never a key', () => {
    expect(getCloudinaryDelivery({ CLOUDINARY_CLOUD_NAME: 'kicks-e2e' })).toEqual({
      cloudName: 'kicks-e2e',
      folder: 'kicks/products',
    });
  });

  it('refuses a cloud name that could change the URL', () => {
    expect(() => getCloudinaryDelivery({ CLOUDINARY_CLOUD_NAME: 'evil.com/x' })).toThrow(
      'CLOUDINARY_CLOUD_NAME may only contain letters, digits, "_" and "-".',
    );
  });
});

describe('getCloudinaryUploadConfig', () => {
  it('returns every setting when all are present', () => {
    expect(getCloudinaryUploadConfig(FULL_ENV)).toEqual({
      cloudName: 'kicks-test-cloud',
      apiKey: '000000000000000',
      apiSecret: 'test-only-dummy-secret',
      folder: 'kicks/products',
    });
  });

  it.each(['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'])(
    'is null (upload off) when %s is missing or blank',
    (name) => {
      expect(getCloudinaryUploadConfig({ ...FULL_ENV, [name]: '' })).toBeNull();
      expect(getCloudinaryUploadConfig({ ...FULL_ENV, [name]: '   ' })).toBeNull();
    },
  );

  it('never puts the secret in an error message', () => {
    let message = '';
    try {
      getCloudinaryUploadConfig({ ...FULL_ENV, CLOUDINARY_FOLDER: '../x' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe('');
    expect(message).not.toContain('test-only-dummy-secret');
    expect(message).not.toContain('000000000000000');
  });
});

describe('configureCloudinary', () => {
  it('configures the SDK for HTTPS once per set of credentials', () => {
    const settings = getCloudinaryUploadConfig(FULL_ENV);
    if (!settings) throw new Error('expected a config');

    configureCloudinary(settings);
    configureCloudinary({ ...settings });

    expect(config).toHaveBeenCalledTimes(1);
    expect(config).toHaveBeenCalledWith({
      cloud_name: 'kicks-test-cloud',
      api_key: '000000000000000',
      api_secret: 'test-only-dummy-secret',
      secure: true,
    });

    configureCloudinary({ ...settings, apiSecret: 'rotated-test-secret' });
    expect(config).toHaveBeenCalledTimes(2);
  });
});

describe('isOwnCloudinaryImageUrl', () => {
  const delivery = { cloudName: 'kicks-test-cloud', folder: 'kicks/products' };

  it.each([
    'https://res.cloudinary.com/kicks-test-cloud/image/upload/kicks/products/abc123.jpg',
    'https://res.cloudinary.com/kicks-test-cloud/image/upload/v1734000000/kicks/products/abc123.webp',
  ])('accepts %s', (url) => {
    expect(isOwnCloudinaryImageUrl(url, delivery)).toBe(true);
  });

  it.each([
    ['another cloud', 'https://res.cloudinary.com/other/image/upload/kicks/products/a.jpg'],
    ['another folder', 'https://res.cloudinary.com/kicks-test-cloud/image/upload/other/a.jpg'],
    [
      'a subfolder',
      'https://res.cloudinary.com/kicks-test-cloud/image/upload/kicks/products/x/a.jpg',
    ],
    ['plain HTTP', 'http://res.cloudinary.com/kicks-test-cloud/image/upload/kicks/products/a.jpg'],
    [
      'a transformation',
      'https://res.cloudinary.com/kicks-test-cloud/image/upload/w_100/kicks/products/a.jpg',
    ],
    ['a video', 'https://res.cloudinary.com/kicks-test-cloud/video/upload/kicks/products/a.mp4'],
    [
      'a look-alike host',
      'https://res.cloudinary.com.evil.test/kicks-test-cloud/image/upload/kicks/products/a.jpg',
    ],
    [
      'a query string',
      'https://res.cloudinary.com/kicks-test-cloud/image/upload/kicks/products/a.jpg?x=1',
    ],
  ])('refuses %s', (_name, url) => {
    expect(isOwnCloudinaryImageUrl(url, delivery)).toBe(false);
  });
});
