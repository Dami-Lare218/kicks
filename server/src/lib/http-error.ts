import type { FieldErrors } from '@kicks/shared';

/**
 * An expected error with an HTTP status. Its message is safe to send to the
 * client; the error handler turns it into the standard failure response.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly fieldErrors: FieldErrors | undefined;
  /** An order the error refers to, safe to show to its owner. */
  readonly orderId: string | undefined;

  constructor(
    status: number,
    message: string,
    fieldErrors?: FieldErrors,
    options: { orderId?: string } = {},
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.orderId = options.orderId;
  }
}
