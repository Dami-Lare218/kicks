/** localStorage key for the login token (docs/auth.md: the client stores the token). */
const TOKEN_KEY = 'kicks.token';

// localStorage can throw (for example in some private-browsing modes); treat that as "no token".

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function storeToken(token: string): void {
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Not persisted: the user stays signed in until the page is reloaded.
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Nothing to clear.
  }
}
