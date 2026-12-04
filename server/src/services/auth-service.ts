import bcrypt from 'bcryptjs';
import { mongo } from 'mongoose';

import type { AuthResult, LoginInput, PublicUser, SignupInput } from '@kicks/shared';

import { HttpError } from '../lib/http-error.js';
import { User, type UserDocument } from '../models/user.js';
import { signToken } from './token-service.js';

const BCRYPT_COST = 12;
const DUPLICATE_KEY_CODE = 11000;
const EMAIL_IN_USE_MESSAGE = 'An account with this email already exists';
const INVALID_CREDENTIALS_MESSAGE = 'Invalid email or password';

/**
 * A real bcrypt hash of a random value, compared against when the email is
 * unknown so a failed login takes the same time either way (no user enumeration).
 */
const TIMING_SAFE_HASH = bcrypt.hashSync(crypto.randomUUID(), BCRYPT_COST);

export function toPublicUser(user: UserDocument): PublicUser {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

function emailInUseError(): HttpError {
  return new HttpError(409, EMAIL_IN_USE_MESSAGE, { email: [EMAIL_IN_USE_MESSAGE] });
}

/** Creates a customer account. The role is never taken from the request. */
export async function signUp(input: SignupInput): Promise<AuthResult> {
  if (await User.exists({ email: input.email })) {
    throw emailInUseError();
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);

  try {
    const user = await User.create({ name: input.name, email: input.email, passwordHash });
    return { token: signToken(user.id), user: toPublicUser(user) };
  } catch (error) {
    // Two signups with the same email can pass the check above at once.
    if (error instanceof mongo.MongoServerError && error.code === DUPLICATE_KEY_CODE) {
      throw emailInUseError();
    }
    throw error;
  }
}

export async function logIn(input: LoginInput): Promise<AuthResult> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const passwordMatches = await bcrypt.compare(
    input.password,
    user?.passwordHash ?? TIMING_SAFE_HASH,
  );

  if (!user || !passwordMatches) {
    throw new HttpError(401, INVALID_CREDENTIALS_MESSAGE);
  }

  return { token: signToken(user.id), user: toPublicUser(user) };
}

export async function getUserById(id: string): Promise<PublicUser | null> {
  if (!mongo.ObjectId.isValid(id)) {
    return null;
  }
  const user = await User.findById(id);
  return user ? toPublicUser(user) : null;
}
