import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { UserRole } from '@kicks/shared';

type Filter = Record<string, unknown>;
type Update = Record<string, unknown>;

const updateOne = jest.fn<(filter: Filter, update: Update) => Promise<{ modifiedCount: number }>>();
const lean = jest.fn<() => Promise<{ role: UserRole } | null>>();
const select = jest.fn(() => ({ lean }));
const findOne = jest.fn((_filter: Filter) => ({ select }));
const create = jest.fn();

jest.unstable_mockModule('../models/user.js', () => ({
  User: { updateOne, findOne, create },
}));

const connectToDatabase = jest.fn();
const disconnectFromDatabase = jest.fn();

jest.unstable_mockModule('../config/database.js', () => ({
  connectToDatabase,
  disconnectFromDatabase,
}));

// Load the script only after its dependencies are mocked. Importing it must not run it.
const { assertNotTestDatabase, assertNotTestEnvironment, parseEmailArgument, promoteToAdmin } =
  await import('./promote-admin.js');

describe('promote-admin script', () => {
  it('does not connect or change anything when imported', () => {
    expect(connectToDatabase).not.toHaveBeenCalled();
    expect(updateOne).not.toHaveBeenCalled();
  });
});

describe('parseEmailArgument', () => {
  it('trims and lowercases the email like stored accounts', () => {
    expect(parseEmailArgument(['  Ada@Example.COM '])).toBe('ada@example.com');
  });

  it('requires exactly one argument', () => {
    expect(() => parseEmailArgument([])).toThrow(/^Usage:/);
    expect(() => parseEmailArgument(['a@example.com', 'b@example.com'])).toThrow(/^Usage:/);
  });

  it('rejects something that is not an email address', () => {
    expect(() => parseEmailArgument(['not-an-email'])).toThrow(
      'That is not a valid email address.',
    );
  });

  it('rejects an option-like argument such as --demote', () => {
    expect(() => parseEmailArgument(['--demote'])).toThrow('That is not a valid email address.');
  });
});

describe('assertNotTestEnvironment', () => {
  it('refuses NODE_ENV=test', () => {
    expect(() => {
      assertNotTestEnvironment('test');
    }).toThrow('Refusing to promote: NODE_ENV is test.');
  });

  it.each(['development', 'production', undefined])('allows NODE_ENV=%s', (nodeEnv) => {
    expect(() => {
      assertNotTestEnvironment(nodeEnv);
    }).not.toThrow();
  });
});

describe('assertNotTestDatabase', () => {
  it.each(['kicks-test', 'KICKS_TEST', 'test'])('refuses the %s database', (name) => {
    expect(() => {
      assertNotTestDatabase(name);
    }).toThrow(`Refusing to promote in "${name}"`);
  });

  it('allows the development database', () => {
    expect(() => {
      assertNotTestDatabase('kicks');
    }).not.toThrow();
  });
});

describe('promoteToAdmin', () => {
  beforeEach(() => {
    updateOne.mockReset();
    lean.mockReset();
  });

  it('promotes a customer with one update that only matches customers', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 1 });

    await expect(promoteToAdmin('ada@example.com')).resolves.toBe('promoted');

    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(updateOne).toHaveBeenCalledWith(
      { email: 'ada@example.com', role: 'customer' },
      { $set: { role: 'admin' } },
    );
    expect(findOne).not.toHaveBeenCalled();
  });

  it('leaves an existing admin unchanged and reports it', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });
    lean.mockResolvedValue({ role: 'admin' });

    await expect(promoteToAdmin('boss@example.com')).resolves.toBe('already-admin');

    expect(updateOne).toHaveBeenCalledTimes(1);
    expect(findOne).toHaveBeenCalledWith({ email: 'boss@example.com' });
  });

  it('never creates a user for an unknown email', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });
    lean.mockResolvedValue(null);

    await expect(promoteToAdmin('nobody@example.com')).rejects.toThrow(
      'No account uses that email. Sign up first, then run this again.',
    );

    expect(create).not.toHaveBeenCalled();
    expect(updateOne).toHaveBeenCalledTimes(1);
  });

  it('reports a failure if the account is still a customer after the update', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });
    lean.mockResolvedValue({ role: 'customer' });

    await expect(promoteToAdmin('ada@example.com')).rejects.toThrow(
      'The account could not be promoted. Please try again.',
    );
  });

  it('can never demote: no update ever writes the customer role or upserts', async () => {
    updateOne.mockResolvedValue({ modifiedCount: 0 });
    lean.mockResolvedValue({ role: 'admin' });
    await promoteToAdmin('boss@example.com');
    updateOne.mockResolvedValue({ modifiedCount: 1 });
    await promoteToAdmin('ada@example.com');

    for (const call of updateOne.mock.calls) {
      const [filter, update] = call;
      expect(filter.role).toBe('customer');
      expect(update).toEqual({ $set: { role: 'admin' } });
      expect(call).toHaveLength(2);
    }
  });
});
