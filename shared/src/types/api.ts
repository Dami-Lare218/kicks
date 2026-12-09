/** Field name → messages. Only present on `400` validation failures. */
export type FieldErrors = Record<string, string[]>;

export interface ApiSuccess<T> {
  success: true;
  data: T;
}

export interface ApiFailure {
  success: false;
  error: string;
  fieldErrors?: FieldErrors;
  /** The order an error refers to, for example an earlier checkout whose payment went through. */
  orderId?: string;
}

/** The single response format for every API route (docs/api.md). */
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
