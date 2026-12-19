import type { ApiResponse, FieldErrors } from '@kicks/shared';

import { getStoredToken } from '@/features/auth/token-storage';

const NETWORK_ERROR_MESSAGE = "We couldn't reach Kicks. Check your connection and try again.";
const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

/** A failed API call: the HTTP status, a message safe to show, and any per-field errors. */
export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors;
  /** An order the error refers to, when the API names one. */
  readonly orderId: string | null;

  constructor(
    status: number,
    message: string,
    fieldErrors: FieldErrors = {},
    orderId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.orderId = orderId;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Sent as JSON, or as multipart when it is `FormData` (photo uploads). */
  body?: unknown;
  /** Cancels the request, for example when a newer one replaces it. */
  signal?: AbortSignal;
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
  const isFormData = options.body instanceof FormData;
  // The browser sets the multipart Content-Type, with its boundary, for FormData.
  if (options.body !== undefined && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }
  let body: BodyInit | null = null;
  if (options.body instanceof FormData) {
    body = options.body;
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
      signal: options.signal ?? null,
    });
  } catch (error) {
    // A cancelled request is not a network failure: let the caller ignore it.
    if (options.signal?.aborted) {
      throw error;
    }
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(response.status, UNEXPECTED_ERROR_MESSAGE);
  }

  if (!payload.success) {
    throw new ApiError(
      response.status,
      payload.error,
      payload.fieldErrors,
      payload.orderId ?? null,
    );
  }
  return payload.data;
}
