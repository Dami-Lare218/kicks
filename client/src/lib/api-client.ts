import type { ApiResponse, FieldErrors } from '@kicks/shared';

import { getStoredToken } from '@/features/auth/token-storage';

const NETWORK_ERROR_MESSAGE = "We couldn't reach Kicks. Check your connection and try again.";
const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** A failed API call: the HTTP status, a message safe to show, and any per-field errors. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors;

  constructor(status: number, message: string, fieldErrors: FieldErrors = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
}

/**
 * Calls the Kicks API (`/api`, proxied to the server in development), attaching
 * the stored token, and returns the `data` of a successful response.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' });
  const token = getStoredToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? null : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(response.status, UNEXPECTED_ERROR_MESSAGE);
  }

  if (!payload.success) {
    throw new ApiError(response.status, payload.error, payload.fieldErrors);
  }
  return payload.data;
}
