import type { AuthResult, LoginInput, PublicUser, SignupInput } from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

export async function signUpRequest(input: SignupInput): Promise<AuthResult> {
  return apiRequest<AuthResult>('/users', { method: 'POST', body: input });
}

export async function logInRequest(input: LoginInput): Promise<AuthResult> {
  return apiRequest<AuthResult>('/sessions', { method: 'POST', body: input });
}

export async function fetchCurrentUser(): Promise<PublicUser> {
  const data = await apiRequest<{ user: PublicUser }>('/users/me');
  return data.user;
}
