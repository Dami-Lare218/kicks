import { type ChangeEvent, type HTMLAttributes, type JSX } from 'react';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface FormFieldProps {
  id: string;
  label: string;
  type: 'text' | 'email' | 'password' | 'tel';
  value: string;
  autoComplete: string;
  error: string | undefined;
  hint?: string;
  /** Which on-screen keyboard to show, for example `tel`. */
  inputMode?: HTMLAttributes<HTMLInputElement>['inputMode'];
  onChange: (value: string) => void;
}

/** A labelled input with an optional hint and an inline error linked for screen readers. */
export function FormField({
  id,
  label,
  type,
  value,
  autoComplete,
  error,
  hint,
  inputMode,
  onChange,
}: FormFieldProps): JSX.Element {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ');

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id} className="text-sm text-ink">
        {label}
      </Label>
      <Input
        id={id}
        name={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onChange(event.target.value);
        }}
        className="h-11 px-3 text-base text-ink md:text-base"
      />
      {hint && !error ? (
        <p id={hintId} className="text-sm text-slate">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
