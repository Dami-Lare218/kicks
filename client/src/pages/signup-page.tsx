import { type JSX } from 'react';
import { Navigate, useLocation } from 'react-router';

import { AuthPageLayout } from '@/features/auth/auth-page-layout';
import { getReturnPath } from '@/features/auth/return-path';
import { SignupForm } from '@/features/auth/signup-form';
import { useAuth } from '@/features/auth/use-auth';

export function SignupPage(): JSX.Element {
  const { status } = useAuth();
  const location = useLocation();

  // Signed-in visitors (including straight after signing up) go back where they came from,
  // such as a product with its chosen size, if that is a safe local path; otherwise home.
  if (status === 'authenticated') {
    return <Navigate to={getReturnPath(location.state)} replace />;
  }

  return (
    <AuthPageLayout
      title="Create your account."
      intro="Sign up with your name, email and a password."
    >
      <SignupForm />
    </AuthPageLayout>
  );
}
