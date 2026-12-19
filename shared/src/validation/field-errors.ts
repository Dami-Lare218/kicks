import type { z } from 'zod';

import type { FieldErrors } from '../types/api.js';

/** The key for issues about the whole input rather than one field. */
export const FORM_ERROR_KEY = '_form';

/**
 * Groups Zod issues by their full path, joined with dots, so an error inside an
 * array reaches the right row: `variants.2.size`, `images.0`. Unlike
 * `z.flattenError`, which keeps only the first path segment (`variants`), this
 * lets a form show a message beside the exact input. Messages keep Zod's order.
 */
export function fieldErrorsByPath(error: z.ZodError): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : FORM_ERROR_KEY;
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fieldErrors;
}
