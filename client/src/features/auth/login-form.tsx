import { type JSX } from 'react';
import { Link, useLocation } from 'react-router';

import { loginSchema } from '@kicks/shared';

import { Button } from '@/components/ui/button';

import { FormField } from './form-field';
import { toReturnState } from './return-path';
import { useAuth } from './use-auth';
import { useAuthForm } from './use-auth-form';

export function LoginForm(): JSX.Element {
  const { logIn } = useAuth();
  const location = useLocation();
  const { values, fieldErrors, formError, isSubmitting, setValue, handleSubmit } = useAuthForm(
    loginSchema,
    { email: '', password: '' },
    logIn,
  );

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        void handleSubmit(event);
      }}
    >
      <FormField
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        value={values.email}
        error={fieldErrors.email}
        onChange={(value) => {
          setValue('email', value);
        }}
      />
      <FormField
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        value={values.password}
        error={fieldErrors.password}
        onChange={(value) => {
          setValue('password', value);
        }}
      />

      <p role="alert" aria-live="assertive" className="text-sm text-destructive empty:hidden">
        {formError}
      </p>

      <Button type="submit" size="lg" disabled={isSubmitting} className="h-12 text-base focus-ring">
        {isSubmitting ? 'Logging in…' : 'Log in'}
      </Button>

      <p className="text-sm text-slate">
        New to Kicks?{' '}
        <Link
          to="/signup"
          // Keep the return path, so switching between login and signup still goes back.
          state={toReturnState(location.state)}
          className="rounded font-medium text-ink underline underline-offset-4 focus-ring"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
