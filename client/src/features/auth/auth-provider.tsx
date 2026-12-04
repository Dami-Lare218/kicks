import { useCallback, useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';

import type { AuthResult, LoginInput, PublicUser, SignupInput } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

import { fetchCurrentUser, logInRequest, signUpRequest } from './auth-api';
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context';
import { clearStoredToken, getStoredToken, storeToken } from './token-storage';

interface AuthState {
  status: AuthStatus;
  user: PublicUser | null;
}

const ANONYMOUS: AuthState = { status: 'anonymous', user: null };

function getInitialState(): AuthState {
  return getStoredToken() ? { status: 'loading', user: null } : ANONYMOUS;
}

export function AuthProvider({ children }: { children: ReactNode }): JSX.Element {
  const [state, setState] = useState<AuthState>(getInitialState);
  const isRestoring = state.status === 'loading';

  // Restore the session from a stored token once on page load.
  useEffect(() => {
    if (!isRestoring) {
      return;
    }
    let cancelled = false;

    async function restoreSession(): Promise<void> {
      try {
        const user = await fetchCurrentUser();
        if (!cancelled) {
          setState({ status: 'authenticated', user });
        }
      } catch (error) {
        // A rejected token (invalid, tampered or expired) is discarded. On other
        // failures, such as the server being unreachable, keep it for next time.
        if (error instanceof ApiError && error.status === 401) {
          clearStoredToken();
        }
        if (!cancelled) {
          setState(ANONYMOUS);
        }
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [isRestoring]);

  const completeAuth = useCallback((result: AuthResult): void => {
    storeToken(result.token);
    setState({ status: 'authenticated', user: result.user });
  }, []);

  const signUp = useCallback(
    async (input: SignupInput): Promise<void> => {
      completeAuth(await signUpRequest(input));
    },
    [completeAuth],
  );

  const logIn = useCallback(
    async (input: LoginInput): Promise<void> => {
      completeAuth(await logInRequest(input));
    },
    [completeAuth],
  );

  const logOut = useCallback((): void => {
    clearStoredToken();
    setState(ANONYMOUS);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ status: state.status, user: state.user, signUp, logIn, logOut }),
    [state, signUp, logIn, logOut],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}
