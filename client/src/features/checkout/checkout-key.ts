const STORAGE_KEY = 'kicks.checkout-key';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readStored(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * The key for this checkout attempt. It is kept in `sessionStorage`, so a
 * repeated submit (a double click, or a retry after a lost response) sends the
 * same key and the server returns the same order instead of a second one.
 */
export function getCheckoutKey(): string {
  const stored = readStored();
  if (stored && UUID_PATTERN.test(stored)) {
    return stored;
  }
  const key = crypto.randomUUID();
  try {
    sessionStorage.setItem(STORAGE_KEY, key);
  } catch {
    // Storage unavailable (e.g. private mode limits): the key still works for this submit.
  }
  return key;
}

/** Ends this attempt, so the next checkout gets a new key. */
export function clearCheckoutKey(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing stored.
  }
}
