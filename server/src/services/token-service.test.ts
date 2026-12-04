import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import jwt from 'jsonwebtoken';

import { getJwtSecret, signToken, verifyToken } from './token-service.js';

// Test-only secrets: never real credentials.
const TEST_SECRET = 'test-only-secret-that-is-at-least-32-characters-long';
const OTHER_SECRET = 'a-different-test-secret-also-at-least-32-characters';
const USER_ID = '665f1c2b9d3e4a0012345678';
const ONE_DAY_SECONDS = 24 * 60 * 60;

const originalSecret = process.env.JWT_SECRET;
const originalExpiresIn = process.env.JWT_EXPIRES_IN;

function restoreEnv(name: 'JWT_SECRET' | 'JWT_EXPIRES_IN', value: string | undefined): void {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, name);
  } else {
    process.env[name] = value;
  }
}

function decodePayload(token: string): jwt.JwtPayload {
  const decoded = jwt.decode(token, { json: true });
  if (!decoded) {
    throw new Error('Token could not be decoded');
  }
  return decoded;
}

beforeEach(() => {
  process.env.JWT_SECRET = TEST_SECRET;
  delete process.env.JWT_EXPIRES_IN;
});

afterEach(() => {
  restoreEnv('JWT_SECRET', originalSecret);
  restoreEnv('JWT_EXPIRES_IN', originalExpiresIn);
});

describe('getJwtSecret', () => {
  it('returns the configured secret', () => {
    expect(getJwtSecret()).toBe(TEST_SECRET);
  });

  it('throws when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;

    expect(() => getJwtSecret()).toThrow('JWT_SECRET must be set to at least 32 characters');
  });

  it('throws when JWT_SECRET is shorter than 32 characters', () => {
    process.env.JWT_SECRET = 'a'.repeat(31);

    expect(() => getJwtSecret()).toThrow('JWT_SECRET must be set to at least 32 characters');
  });

  it('accepts a secret of exactly 32 characters', () => {
    process.env.JWT_SECRET = 'a'.repeat(32);

    expect(getJwtSecret()).toBe('a'.repeat(32));
  });
});

describe('signToken', () => {
  it('signs an HS256 token whose subject is the user id', () => {
    const token = signToken(USER_ID);
    const header = jwt.decode(token, { complete: true })?.header;

    expect(header?.alg).toBe('HS256');
    expect(decodePayload(token).sub).toBe(USER_ID);
  });

  it('carries no data other than the standard claims', () => {
    const payload = decodePayload(signToken(USER_ID));

    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
  });

  it('expires after one day by default', () => {
    const payload = decodePayload(signToken(USER_ID));

    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(ONE_DAY_SECONDS);
  });

  it('uses JWT_EXPIRES_IN when it is set', () => {
    process.env.JWT_EXPIRES_IN = '2h';
    const payload = decodePayload(signToken(USER_ID));

    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(2 * 60 * 60);
  });

  it('falls back to one day when JWT_EXPIRES_IN is blank', () => {
    process.env.JWT_EXPIRES_IN = '   ';
    const payload = decodePayload(signToken(USER_ID));

    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(ONE_DAY_SECONDS);
  });

  it('can be verified with the configured secret', () => {
    expect(jwt.verify(signToken(USER_ID), TEST_SECRET, { algorithms: ['HS256'] })).toMatchObject({
      sub: USER_ID,
    });
  });

  it('throws when JWT_SECRET is missing', () => {
    delete process.env.JWT_SECRET;

    expect(() => signToken(USER_ID)).toThrow('JWT_SECRET must be set');
  });
});

describe('verifyToken', () => {
  it('returns the user id for a valid token', () => {
    expect(verifyToken(signToken(USER_ID))).toBe(USER_ID);
  });

  it('returns null for a token signed with a different secret', () => {
    const token = jwt.sign({}, OTHER_SECRET, { algorithm: 'HS256', subject: USER_ID });

    expect(verifyToken(token)).toBeNull();
  });

  it('returns null for a token whose payload was tampered with', () => {
    const [header, , signature] = signToken(USER_ID).split('.');
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: 'another-user-id', iat: Math.floor(Date.now() / 1000) }),
    ).toString('base64url');

    expect(verifyToken(`${header ?? ''}.${forgedPayload}.${signature ?? ''}`)).toBeNull();
  });

  it('returns null for an expired token', () => {
    const expired = jwt.sign({ exp: Math.floor(Date.now() / 1000) - 60 }, TEST_SECRET, {
      algorithm: 'HS256',
      subject: USER_ID,
    });

    expect(verifyToken(expired)).toBeNull();
  });

  it('returns null for a token that is not valid yet', () => {
    const future = jwt.sign({}, TEST_SECRET, {
      algorithm: 'HS256',
      subject: USER_ID,
      notBefore: '1h',
    });

    expect(verifyToken(future)).toBeNull();
  });

  it('returns null for a token signed with another HMAC algorithm', () => {
    const token = jwt.sign({}, TEST_SECRET, { algorithm: 'HS512', subject: USER_ID });

    expect(verifyToken(token)).toBeNull();
  });

  it('returns null for an unsigned ("alg: none") token', () => {
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({ sub: USER_ID })).toString('base64url');

    expect(verifyToken(`${header}.${payload}.`)).toBeNull();
  });

  it('returns null for a valid token without a subject', () => {
    const token = jwt.sign({ userId: USER_ID }, TEST_SECRET, { algorithm: 'HS256' });

    expect(verifyToken(token)).toBeNull();
  });

  it.each(['', 'not-a-jwt', 'a.b.c'])('returns null for the malformed token %p', (token) => {
    expect(verifyToken(token)).toBeNull();
  });

  it('throws instead of returning null when JWT_SECRET is missing', () => {
    const token = signToken(USER_ID);
    delete process.env.JWT_SECRET;

    // A server misconfiguration must surface, not look like a bad token.
    expect(() => verifyToken(token)).toThrow('JWT_SECRET must be set');
  });
});
