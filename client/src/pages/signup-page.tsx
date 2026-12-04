import { type JSX } from 'react';
import { Navigate } from 'react-router';

import { AuthPageLayout } from '@/features/auth/auth-page-layout';
import { SignupForm } from '@/features/auth/signup-form';
import { useAuth } from '@/features/auth/use-auth';

export function SignupPage(): JSX.Element {
  const { status } = useAuth();

  // Signed-in visitors (including straight after signing up) go to the home page.
  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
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
