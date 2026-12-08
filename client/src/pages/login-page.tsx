import { type JSX } from 'react';
import { Navigate, useLocation } from 'react-router';

import { AuthPageLayout } from '@/features/auth/auth-page-layout';
import { getReturnPath } from '@/features/auth/return-path';
import { LoginForm } from '@/features/auth/login-form';
import { useAuth } from '@/features/auth/use-auth';

export function LoginPage(): JSX.Element {
  const { status } = useAuth();
  const location = useLocation();

  // Signed-in visitors (including straight after logging in) go back where they came from,
  // such as a product with its chosen size, if that is a safe local path; otherwise home.
  if (status === 'authenticated') {
    return <Navigate to={getReturnPath(location.state)} replace />;
  }

  return (
    <AuthPageLayout
      title="Welcome back."
      intro="Log in with the email and password you signed up with."
    >
      <LoginForm />
    </AuthPageLayout>
  );
}
