import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { clearStoredToken, getStoredToken, storeToken } from './token-storage';

const TOKEN_KEY = 'kicks.token';

/** In-memory stand-in for window.localStorage (Jest runs these tests in Node). */
class MemoryStorage {
  readonly items = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, value);
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }
}

/** A storage whose every method throws, as in some private-browsing modes. */
class BrokenStorage {
  getItem(): string | null {
    throw new Error('SecurityError: storage is disabled');
  }

  setItem(): void {
    throw new Error('QuotaExceededError');
  }

  removeItem(): void {
    throw new Error('SecurityError: storage is disabled');
  }
}

function installWindow(localStorage: MemoryStorage | BrokenStorage): void {
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage },
    configurable: true,
    writable: true,
  });
}

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  installWindow(storage);
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
});

describe('token storage', () => {
  it('returns null when no token is stored', () => {
    expect(getStoredToken()).toBeNull();
  });

  it('stores the token under the kicks.token key and reads it back', () => {
    storeToken('header.payload.signature');

    expect(storage.items.get(TOKEN_KEY)).toBe('header.payload.signature');
    expect(getStoredToken()).toBe('header.payload.signature');
  });

  it('replaces a previously stored token', () => {
    storeToken('old.token.value');
    storeToken('new.token.value');

    expect(getStoredToken()).toBe('new.token.value');
  });

  it('clears the stored token on logout', () => {
    storeToken('header.payload.signature');

    clearStoredToken();

    expect(getStoredToken()).toBeNull();
    expect(storage.items.has(TOKEN_KEY)).toBe(false);
  });

  it('leaves other localStorage entries untouched when clearing', () => {
    storage.setItem('other.key', 'keep me');
    storeToken('header.payload.signature');

    clearStoredToken();

    expect(storage.getItem('other.key')).toBe('keep me');
  });

  it('treats unavailable storage as "no token" instead of throwing', () => {
    installWindow(new BrokenStorage());

    expect(getStoredToken()).toBeNull();
    expect(() => {
      storeToken('header.payload.signature');
    }).not.toThrow();
    expect(() => {
      clearStoredToken();
    }).not.toThrow();
  });

  it('returns null when there is no window at all', () => {
    Reflect.deleteProperty(globalThis, 'window');

    expect(getStoredToken()).toBeNull();
  });
});
