import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { loginSchema, signupSchema, USER_ROLES, userRoleSchema } from './auth.js';

const VALID_SIGNUP = { name: 'Ada Obi', email: 'ada@example.com', password: 'correct-horse' };

/** Field → messages for a failed parse; empty when the input is valid. */
function fieldErrorsOf(schema: z.ZodType, input: unknown): Record<string, string[] | undefined> {
  const result = schema.safeParse(input);
  return result.success ? {} : z.flattenError(result.error).fieldErrors;
}

describe('userRoleSchema', () => {
  it('accepts exactly the customer and admin roles', () => {
    expect(USER_ROLES).toEqual(['customer', 'admin']);
    expect(userRoleSchema.safeParse('customer').success).toBe(true);
    expect(userRoleSchema.safeParse('admin').success).toBe(true);
  });

  it('rejects any other role', () => {
    expect(userRoleSchema.safeParse('superadmin').success).toBe(false);
    expect(userRoleSchema.safeParse('').success).toBe(false);
  });
});

describe('signupSchema', () => {
  it('accepts a valid name, email and password', () => {
    expect(signupSchema.parse(VALID_SIGNUP)).toEqual(VALID_SIGNUP);
  });

  it('trims the name and trims and lowercases the email', () => {
    const parsed = signupSchema.parse({
      ...VALID_SIGNUP,
      name: '  Ada Obi  ',
      email: '  Ada@Example.COM ',
    });

    expect(parsed.name).toBe('Ada Obi');
    expect(parsed.email).toBe('ada@example.com');
  });

  it('does not trim the password', () => {
    const parsed = signupSchema.parse({ ...VALID_SIGNUP, password: '  spaced pass  ' });

    expect(parsed.password).toBe('  spaced pass  ');
  });

  it('strips unknown keys such as a client-supplied role', () => {
    const parsed = signupSchema.parse({ ...VALID_SIGNUP, role: 'admin', isAdmin: true });

    expect(parsed).toEqual(VALID_SIGNUP);
    expect(parsed).not.toHaveProperty('role');
  });

  it('reports a separate error for each invalid field', () => {
    const errors = fieldErrorsOf(signupSchema, { name: '', email: 'ada@', password: 'short' });

    expect(errors.name).toEqual(['Enter your name']);
    expect(errors.email).toEqual(['Enter a valid email address']);
    expect(errors.password).toEqual(['Password must be at least 8 characters']);
  });

  it('rejects a name made only of whitespace', () => {
    expect(fieldErrorsOf(signupSchema, { ...VALID_SIGNUP, name: '   ' }).name).toEqual([
      'Enter your name',
    ]);
  });

  it('accepts an 80-character name and rejects an 81-character name', () => {
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, name: 'a'.repeat(80) }).success).toBe(true);
    expect(fieldErrorsOf(signupSchema, { ...VALID_SIGNUP, name: 'a'.repeat(81) }).name).toEqual([
      'Name must be at most 80 characters',
    ]);
  });

  it.each(['plainaddress', 'ada@', '@example.com', 'ada@example', 'ada example@x.com'])(
    'rejects the invalid email %p',
    (email) => {
      expect(fieldErrorsOf(signupSchema, { ...VALID_SIGNUP, email }).email).toEqual([
        'Enter a valid email address',
      ]);
    },
  );

  it('accepts passwords of exactly 8 and 72 characters', () => {
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, password: 'a'.repeat(8) }).success).toBe(true);
    expect(signupSchema.safeParse({ ...VALID_SIGNUP, password: 'a'.repeat(72) }).success).toBe(
      true,
    );
  });

  it('rejects a 7-character password and a 73-character password', () => {
    expect(
      fieldErrorsOf(signupSchema, { ...VALID_SIGNUP, password: 'a'.repeat(7) }).password,
    ).toEqual(['Password must be at least 8 characters']);
    expect(
      fieldErrorsOf(signupSchema, { ...VALID_SIGNUP, password: 'a'.repeat(73) }).password,
    ).toEqual(['Password must be at most 72 characters']);
  });

  it('rejects missing fields and non-string values', () => {
    const errors = fieldErrorsOf(signupSchema, { name: 42 });

    expect(errors.name).toHaveLength(1);
    expect(errors.email).toHaveLength(1);
    expect(errors.password).toHaveLength(1);
  });

  it('rejects a body that is not an object', () => {
    expect(signupSchema.safeParse(undefined).success).toBe(false);
    expect(signupSchema.safeParse('ada@example.com').success).toBe(false);
  });
});

describe('loginSchema', () => {
  it('accepts an email and password and normalises the email', () => {
    expect(loginSchema.parse({ email: ' ADA@example.com ', password: 'anything' })).toEqual({
      email: 'ada@example.com',
      password: 'anything',
    });
  });

  it('does not apply the signup length rules to the password', () => {
    // Login only checks presence, so it never reveals the password policy for an account.
    expect(loginSchema.safeParse({ email: 'ada@example.com', password: 'x' }).success).toBe(true);
  });

  it('requires a password', () => {
    expect(fieldErrorsOf(loginSchema, { email: 'ada@example.com', password: '' }).password).toEqual(
      ['Enter your password'],
    );
  });

  it('requires a valid email', () => {
    expect(fieldErrorsOf(loginSchema, { email: 'not-an-email', password: 'x' }).email).toEqual([
      'Enter a valid email address',
    ]);
  });

  it('strips unknown keys', () => {
    expect(
      loginSchema.parse({ email: 'ada@example.com', password: 'x', role: 'admin' }),
    ).not.toHaveProperty('role');
  });
});
