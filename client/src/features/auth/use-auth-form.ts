import { useState, type SubmitEvent } from 'react';

import { z, type FieldErrors } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

interface AuthForm<TValues> {
  values: TValues;
  fieldErrors: Partial<Record<keyof TValues, string>>;
  formError: string | null;
  isSubmitting: boolean;
  setValue: (field: keyof TValues, value: string) => void;
  handleSubmit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

/** Keeps the first message per field, from either Zod (client) or the API (server). */
function firstErrors<TValues>(
  errors: Partial<FieldErrors>,
): Partial<Record<keyof TValues, string>> {
  const result: Partial<Record<keyof TValues, string>> = {};
  for (const [field, messages] of Object.entries(errors)) {
    const message = messages?.[0];
    if (message) {
      result[field as keyof TValues] = message;
    }
  }
  return result;
}

/**
 * Form state for the auth forms. Validates with the shared Zod schema before
 * calling the API (docs/errors-and-validation.md), then shows any server field
 * errors inline and any other failure as a form-level message.
 */
export function useAuthForm<TValues extends Record<string, string>, TOutput>(
  schema: z.ZodType<TOutput>,
  initialValues: TValues,
  onValid: (data: TOutput) => Promise<void>,
): AuthForm<TValues> {
  const [values, setValues] = useState<TValues>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof TValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setValue(field: keyof TValues, value: string): void {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setFormError(null);

    const result = schema.safeParse(values);
    if (!result.success) {
      setFieldErrors(firstErrors<TValues>(z.flattenError(result.error).fieldErrors));
      return;
    }

    setIsSubmitting(true);
    try {
      await onValid(result.data);
    } catch (error) {
      if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) {
        setFieldErrors(firstErrors<TValues>(error.fieldErrors));
      } else {
        setFormError(error instanceof ApiError ? error.message : UNEXPECTED_ERROR_MESSAGE);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit };
}
