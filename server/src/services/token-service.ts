import jwt, { type SignOptions } from 'jsonwebtoken';

const JWT_ALGORITHM = 'HS256';
const MIN_SECRET_LENGTH = 32;
const DEFAULT_EXPIRES_IN = '1d';

/** Reads JWT_SECRET; throws if it is missing or too short to be safe. */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET must be set to at least ${MIN_SECRET_LENGTH} characters in server/.env.`,
    );
  }
  return secret;
}

function getExpiresIn(): SignOptions['expiresIn'] {
  const value = process.env.JWT_EXPIRES_IN?.trim();
  // `expiresIn` accepts a time span such as "1d", "12h" or "3600" seconds.
  return (value || DEFAULT_EXPIRES_IN) as SignOptions['expiresIn'];
}

export function signToken(userId: string): string {
  return jwt.sign({}, getJwtSecret(), {
    algorithm: JWT_ALGORITHM,
    expiresIn: getExpiresIn(),
    subject: userId,
  });
}

/**
 * Returns the user id from a valid token, or null when the token is invalid,
 * tampered with or expired.
 */
export function verifyToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, getJwtSecret(), { algorithms: [JWT_ALGORITHM] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string') {
      return null;
    }
    return payload.sub;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      // Covers TokenExpiredError and NotBeforeError, which extend it.
      return null;
    }
    throw error;
  }
}
