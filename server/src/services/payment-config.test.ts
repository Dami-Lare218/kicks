import { describe, expect, it } from '@jest/globals';

import { getFlutterwaveConfig } from './payment-config.js';

/** Test-only values passed in directly; the real environment is never read. */
const TEST_KEY = 'FLWSECK_TEST-unit-secret';
const LIVE_KEY = 'FLWSECK-unit-live-looking';

function env(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'development',
    FLW_SECRET_KEY: TEST_KEY,
    FLW_WEBHOOK_SECRET_HASH: 'unit-test-webhook-hash',
    CLIENT_URL: 'http://localhost:5173/',
    ...overrides,
  };
}

describe('getFlutterwaveConfig', () => {
  it('reads the settings with their defaults', () => {
    expect(getFlutterwaveConfig(env())).toEqual({
      secretKey: TEST_KEY,
      webhookSecretHash: 'unit-test-webhook-hash',
      apiBaseUrl: 'https://api.flutterwave.com/v3',
      logoUrl: null,
      clientUrl: 'http://localhost:5173',
      paymentWindowMinutes: 30,
      sweepIntervalSeconds: 60,
    });
  });

  it('takes the payment window, sweep interval, API URL and logo from the environment', () => {
    expect(
      getFlutterwaveConfig(
        env({
          CHECKOUT_PAYMENT_WINDOW_MINUTES: '1',
          RESERVATION_SWEEP_INTERVAL_SECONDS: '2',
          FLW_API_BASE_URL: 'http://localhost:5199/v3/',
          FLW_CHECKOUT_LOGO_URL: 'https://kicks.example/logo.png',
        }),
      ),
    ).toMatchObject({
      paymentWindowMinutes: 1,
      sweepIntervalSeconds: 2,
      apiBaseUrl: 'http://localhost:5199/v3',
      logoUrl: 'https://kicks.example/logo.png',
    });
  });

  it.each(['development', 'test', undefined])(
    'refuses a live secret key when NODE_ENV is %p, without printing it',
    (nodeEnv) => {
      let message = '';
      try {
        getFlutterwaveConfig(env({ NODE_ENV: nodeEnv, FLW_SECRET_KEY: LIVE_KEY }));
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }
      expect(message).toMatch(/Test Mode key/);
      expect(message).not.toContain(LIVE_KEY);
    },
  );

  it('accepts a live key in production', () => {
    expect(
      getFlutterwaveConfig(env({ NODE_ENV: 'production', FLW_SECRET_KEY: LIVE_KEY })).secretKey,
    ).toBe(LIVE_KEY);
  });

  it.each(['FLW_SECRET_KEY', 'FLW_WEBHOOK_SECRET_HASH', 'CLIENT_URL'])(
    'refuses to start without %s, naming only the variable',
    (name) => {
      expect(() => getFlutterwaveConfig(env({ [name]: '  ' }))).toThrow(`${name} must be set`);
    },
  );

  it.each(['0', '-5', '1.5', 'thirty'])('refuses a payment window of %p', (value) => {
    expect(() => getFlutterwaveConfig(env({ CHECKOUT_PAYMENT_WINDOW_MINUTES: value }))).toThrow(
      'CHECKOUT_PAYMENT_WINDOW_MINUTES must be a positive whole number.',
    );
  });

  it('refuses an API URL that is not a URL', () => {
    expect(() => getFlutterwaveConfig(env({ FLW_API_BASE_URL: 'not a url' }))).toThrow(
      'FLW_API_BASE_URL must be a valid URL.',
    );
  });
});
