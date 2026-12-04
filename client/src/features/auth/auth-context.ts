import { createContext } from 'react';

import type { LoginInput, PublicUser, SignupInput } from '@kicks/shared';

/** `loading` only while a stored token is being checked on page load. */
export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface AuthContextValue {
  status: AuthStatus;
  user: PublicUser | null;
  signUp: (input: SignupInput) => Promise<void>;
  logIn: (input: LoginInput) => Promise<void>;
  logOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
