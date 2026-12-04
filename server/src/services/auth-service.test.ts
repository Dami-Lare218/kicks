import { beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import bcrypt from 'bcryptjs';
import { mongo } from 'mongoose';

// --- Mocks (registered before the code under test is imported) -------------

interface FakeUser {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'admin';
  passwordHash?: string;
}

const exists = jest.fn<(filter: unknown) => Promise<{ _id: string } | null>>();
const create = jest.fn<(doc: unknown) => Promise<FakeUser>>();
const select = jest.fn<(fields: string) => Promise<FakeUser | null>>();
const findOne = jest.fn<(filter: unknown) => { select: typeof select }>();
const findById = jest.fn<(id: string) => Promise<FakeUser | null>>();
const signToken = jest.fn<(userId: string) => string>();

// The database is never touched: the User model is replaced by these mocks.
jest.unstable_mockModule('../models/user.js', () => ({
  User: { exists, create, findOne, findById },
}));
jest.unstable_mockModule('./token-service.js', () => ({ signToken }));

const { getUserById, logIn, signUp, toPublicUser } = await import('./auth-service.js');

// --- Fixtures ----------------------------------------------------------------

const USER_ID = '665f1c2b9d3e4a0012345678';
const PASSWORD = 'correct-horse-battery';
const SIGNUP_INPUT = { name: 'Ada Obi', email: 'ada@example.com', password: PASSWORD };
const PUBLIC_USER = { id: USER_ID, name: 'Ada Obi', email: 'ada@example.com', role: 'customer' };
const FAKE_TOKEN = 'signed.jwt.token';

/** The service hashes with bcrypt cost 12, which is deliberately slow in pure JS. */
const BCRYPT_TIMEOUT_MS = 20_000;

/** A low-cost hash of PASSWORD for login fixtures; compare() works at any cost. */
let storedHash = '';

beforeAll(async () => {
  storedHash = await bcrypt.hash(PASSWORD, 4);
});

beforeEach(() => {
  for (const mock of [exists, create, select, findOne, findById, signToken]) {
    mock.mockReset();
  }
  findOne.mockReturnValue({ select });
  signToken.mockReturnValue(FAKE_TOKEN);
});

function storedUser(overrides: Partial<FakeUser> = {}): FakeUser {
  return { ...PUBLIC_USER, role: 'customer', passwordHash: storedHash, ...overrides };
}

/** Awaits a promise that is expected to reject and returns the rejection reason. */
async function rejectionOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject');
}

// --- Tests -------------------------------------------------------------------

describe('toPublicUser', () => {
  it('returns only id, name, email and role, never the password hash', () => {
    const user = storedUser({ passwordHash: 'secret-hash' });

    // The service only reads these fields from the document.
    const result = toPublicUser(user as unknown as Parameters<typeof toPublicUser>[0]);

    expect(result).toEqual(PUBLIC_USER);
    expect(result).not.toHaveProperty('passwordHash');
  });
});

describe('signUp', () => {
  it(
    'creates the user with a bcrypt hash of the password and returns a token and public user',
    async () => {
      exists.mockResolvedValue(null);
      create.mockImplementation((doc) =>
        Promise.resolve({ ...PUBLIC_USER, ...(doc as object) } as FakeUser),
      );

      const result = await signUp(SIGNUP_INPUT);

      expect(exists).toHaveBeenCalledWith({ email: 'ada@example.com' });
      expect(signToken).toHaveBeenCalledWith(USER_ID);
      expect(result).toEqual({ token: FAKE_TOKEN, user: PUBLIC_USER });
      expect(result.user).not.toHaveProperty('passwordHash');
    },
    BCRYPT_TIMEOUT_MS,
  );

  it(
    'stores a cost-12 bcrypt hash that verifies against the password, never the password itself',
    async () => {
      exists.mockResolvedValue(null);
      create.mockResolvedValue(storedUser());

      await signUp(SIGNUP_INPUT);

      const [doc] = create.mock.calls[0] ?? [];
      const { passwordHash } = doc as { passwordHash: string };
      expect(passwordHash).not.toBe(PASSWORD);
      expect(passwordHash).toMatch(/^\$2[aby]\$12\$/);
      expect(bcrypt.getRounds(passwordHash)).toBe(12);
      await expect(bcrypt.compare(PASSWORD, passwordHash)).resolves.toBe(true);
      await expect(bcrypt.compare('wrong-password', passwordHash)).resolves.toBe(false);
    },
    BCRYPT_TIMEOUT_MS,
  );

  it(
    'never sets a role, so the schema default (customer) applies',
    async () => {
      exists.mockResolvedValue(null);
      create.mockResolvedValue(storedUser());

      // Even if extra keys slipped past validation, only these three are saved.
      await signUp({ ...SIGNUP_INPUT, role: 'admin' } as typeof SIGNUP_INPUT);

      expect(create).toHaveBeenCalledWith({
        name: 'Ada Obi',
        email: 'ada@example.com',
        passwordHash: expect.any(String),
      });
    },
    BCRYPT_TIMEOUT_MS,
  );

  it('rejects an email that is already registered with 409 and a field error', async () => {
    exists.mockResolvedValue({ _id: USER_ID });

    await expect(signUp(SIGNUP_INPUT)).rejects.toMatchObject({
      name: 'HttpError',
      status: 409,
      message: 'An account with this email already exists',
      fieldErrors: { email: ['An account with this email already exists'] },
    });
    expect(create).not.toHaveBeenCalled();
    expect(signToken).not.toHaveBeenCalled();
  });

  it(
    'turns a duplicate-key error from a simultaneous signup into the same 409',
    async () => {
      exists.mockResolvedValue(null);
      create.mockRejectedValue(
        new mongo.MongoServerError({ message: 'E11000 duplicate key error', code: 11000 }),
      );

      await expect(signUp(SIGNUP_INPUT)).rejects.toMatchObject({
        status: 409,
        fieldErrors: { email: ['An account with this email already exists'] },
      });
      expect(signToken).not.toHaveBeenCalled();
    },
    BCRYPT_TIMEOUT_MS,
  );

  it(
    'rethrows any other database error unchanged',
    async () => {
      const failure = new mongo.MongoServerError({ message: 'not primary', code: 10107 });
      exists.mockResolvedValue(null);
      create.mockRejectedValue(failure);

      await expect(signUp(SIGNUP_INPUT)).rejects.toBe(failure);
    },
    BCRYPT_TIMEOUT_MS,
  );
});

describe('logIn', () => {
  it('returns a token and the public user for the correct password', async () => {
    select.mockResolvedValue(storedUser());

    const result = await logIn({ email: 'ada@example.com', password: PASSWORD });

    expect(findOne).toHaveBeenCalledWith({ email: 'ada@example.com' });
    expect(select).toHaveBeenCalledWith('+passwordHash');
    expect(signToken).toHaveBeenCalledWith(USER_ID);
    expect(result).toEqual({ token: FAKE_TOKEN, user: PUBLIC_USER });
    expect(result.user).not.toHaveProperty('passwordHash');
  });

  it('returns the stored role, for example admin', async () => {
    select.mockResolvedValue(storedUser({ role: 'admin' }));

    const result = await logIn({ email: 'ada@example.com', password: PASSWORD });

    expect(result.user.role).toBe('admin');
  });

  it('rejects an incorrect password with 401', async () => {
    select.mockResolvedValue(storedUser());

    await expect(
      logIn({ email: 'ada@example.com', password: 'wrong-password' }),
    ).rejects.toMatchObject({ status: 401, message: 'Invalid email or password' });
    expect(signToken).not.toHaveBeenCalled();
  });

  it('rejects a password that differs only in letter case', async () => {
    select.mockResolvedValue(storedUser());

    await expect(
      logIn({ email: 'ada@example.com', password: PASSWORD.toUpperCase() }),
    ).rejects.toMatchObject({ status: 401 });
  });

  it(
    'rejects an unknown email with the same 401 as a wrong password (no user enumeration)',
    async () => {
      select.mockResolvedValue(storedUser());
      const wrongPassword = await rejectionOf(
        logIn({ email: 'ada@example.com', password: 'nope' }),
      );

      select.mockResolvedValue(null);
      const unknownEmail = await rejectionOf(
        logIn({ email: 'nobody@example.com', password: 'nope' }),
      );

      expect(unknownEmail).toMatchObject({ status: 401, message: 'Invalid email or password' });
      expect(unknownEmail).toEqual(wrongPassword);
      expect(signToken).not.toHaveBeenCalled();
    },
    BCRYPT_TIMEOUT_MS,
  );

  it(
    'still runs a bcrypt comparison when the email is unknown',
    async () => {
      select.mockResolvedValue(null);
      const compare = jest.spyOn(bcrypt, 'compare');

      await expect(logIn({ email: 'nobody@example.com', password: 'nope' })).rejects.toMatchObject({
        status: 401,
      });

      // Comparing against a dummy hash keeps the response time the same as a wrong password.
      expect(compare).toHaveBeenCalledTimes(1);
      expect(compare).toHaveBeenCalledWith('nope', expect.stringMatching(/^\$2[aby]\$12\$/));
    },
    BCRYPT_TIMEOUT_MS,
  );
});

describe('getUserById', () => {
  it('returns the public user for an existing id', async () => {
    findById.mockResolvedValue(storedUser());

    const result = await getUserById(USER_ID);

    expect(findById).toHaveBeenCalledWith(USER_ID);
    expect(result).toEqual(PUBLIC_USER);
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('returns null when no user has that id (for example a deleted account)', async () => {
    findById.mockResolvedValue(null);

    await expect(getUserById(USER_ID)).resolves.toBeNull();
  });

  it.each(['', 'not-an-object-id', '123', `${USER_ID}0`])(
    'returns null without querying for the malformed id %p',
    async (id) => {
      await expect(getUserById(id)).resolves.toBeNull();
      expect(findById).not.toHaveBeenCalled();
    },
  );
});
