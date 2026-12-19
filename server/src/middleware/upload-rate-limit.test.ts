import { describe, expect, it } from '@jest/globals';

import { getUploadRateLimitMax } from './upload-rate-limit.js';

describe('getUploadRateLimitMax', () => {
  it('allows 30 uploads per window by default', () => {
    expect(getUploadRateLimitMax({ NODE_ENV: 'production' })).toBe(30);
    expect(getUploadRateLimitMax({ NODE_ENV: 'test' })).toBe(30);
  });

  it('ignores an override outside the test environment', () => {
    expect(getUploadRateLimitMax({ NODE_ENV: 'production', UPLOAD_RATE_LIMIT_MAX: '1000' })).toBe(
      30,
    );
    expect(getUploadRateLimitMax({ NODE_ENV: 'development', UPLOAD_RATE_LIMIT_MAX: '1000' })).toBe(
      30,
    );
  });

  it('honours an override in the test environment', () => {
    expect(getUploadRateLimitMax({ NODE_ENV: 'test', UPLOAD_RATE_LIMIT_MAX: '1000' })).toBe(1000);
  });

  it.each(['0', '-1', '2.5', 'many'])('refuses the test override %p', (value) => {
    expect(() => getUploadRateLimitMax({ NODE_ENV: 'test', UPLOAD_RATE_LIMIT_MAX: value })).toThrow(
      'UPLOAD_RATE_LIMIT_MAX must be a positive whole number.',
    );
  });
});
