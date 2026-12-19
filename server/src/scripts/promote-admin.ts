/**
 * Promotes an existing customer account to `admin` (docs/admin.md). Signup always
 * creates customers, so this is the only way to get an admin.
 *
 * Run it yourself:  npm run admin:promote --workspace=@kicks/server -- <email>
 *
 * Safety rules:
 * - It only ever changes `customer` → `admin`, in one conditional update. There
 *   is no demote option, and no code path writes `role: 'customer'`.
 * - An account that is already an admin is reported and left unchanged.
 * - It never creates a user: an unknown email is an error.
 * - It refuses NODE_ENV=test and any database whose name contains "test"
 *   (E2E tests promote their admins through their own helper).
 * - It logs only the email and the outcome, never the connection string.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import mongoose from 'mongoose';

import { emailSchema, type UserRole } from '@kicks/shared';

import { connectToDatabase, disconnectFromDatabase } from '../config/database.js';
import { User } from '../models/user.js';

const USAGE = 'Usage: npm run admin:promote --workspace=@kicks/server -- <email>';

export type PromotionOutcome = 'promoted' | 'already-admin';

/** Reads exactly one argument and normalises it like account emails (trimmed, lowercase). */
export function parseEmailArgument(args: readonly string[]): string {
  if (args.length !== 1) {
    throw new Error(USAGE);
  }
  const parsed = emailSchema.safeParse(args[0]);
  if (!parsed.success) {
    throw new Error(`That is not a valid email address. ${USAGE}`);
  }
  return parsed.data;
}

/** Refuses the test environment before anything connects. */
export function assertNotTestEnvironment(nodeEnv: string | undefined): void {
  if (nodeEnv === 'test') {
    throw new Error('Refusing to promote: NODE_ENV is test. E2E tests create their own admins.');
  }
}

/** Refuses a database that looks like a test database (checked after connecting). */
export function assertNotTestDatabase(databaseName: string): void {
  if (/test/i.test(databaseName)) {
    throw new Error(`Refusing to promote in "${databaseName}": it looks like a test database.`);
  }
}

/**
 * Makes the account with this (already normalised) email an admin. The update
 * matches only `role: 'customer'`, so it can never touch an admin or create a
 * user. When nothing changed, the account is read only to explain why.
 */
export async function promoteToAdmin(email: string): Promise<PromotionOutcome> {
  const result = await User.updateOne({ email, role: 'customer' }, { $set: { role: 'admin' } });
  if (result.modifiedCount === 1) {
    return 'promoted';
  }

  const account = await User.findOne({ email }).select('role').lean<{ role: UserRole }>();
  if (!account) {
    throw new Error('No account uses that email. Sign up first, then run this again.');
  }
  if (account.role === 'admin') {
    return 'already-admin';
  }
  throw new Error('The account could not be promoted. Please try again.');
}

async function main(): Promise<void> {
  const email = parseEmailArgument(process.argv.slice(2));
  assertNotTestEnvironment(process.env.NODE_ENV);

  await connectToDatabase();
  assertNotTestDatabase(mongoose.connection.name);

  const outcome = await promoteToAdmin(email);
  console.log(
    outcome === 'promoted'
      ? `[admin] ${email} is now an admin.`
      : `[admin] ${email} is already an admin; nothing changed.`,
  );
}

/** True when this file is run as a script, not imported (for example by its tests). */
function isRunDirectly(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === fileURLToPath(import.meta.url);
}

if (isRunDirectly()) {
  try {
    await main();
  } catch (error) {
    console.error(`[admin] ${error instanceof Error ? error.message : 'Unknown error'}`);
    process.exitCode = 1;
  } finally {
    await disconnectFromDatabase();
  }
}
