import { type JSX } from 'react';
import { Navigate } from 'react-router';

import { AuthPageLayout } from '@/features/auth/auth-page-layout';
import { LoginForm } from '@/features/auth/login-form';
import { useAuth } from '@/features/auth/use-auth';

export function LoginPage(): JSX.Element {
  const { status } = useAuth();

  // Signed-in visitors (including straight after logging in) go to the home page.
  if (status === 'authenticated') {
    return <Navigate to="/" replace />;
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
