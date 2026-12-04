import { use } from 'react';

import { AuthContext, type AuthContextValue } from './auth-context';

/** The signed-in user and auth actions. Must be used inside `AuthProvider`. */
export function useAuth(): AuthContextValue {
  const context = use(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return context;
}
