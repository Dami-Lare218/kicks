import { type JSX, type ReactNode } from 'react';

interface AuthPageLayoutProps {
  title: string;
  intro: string;
  children: ReactNode;
}

/**
 * Shared layout for the login and signup pages: a Danfo panel carrying the
 * headline (the same surface as the landing hero) beside a plain Paper form.
 * Stacks on mobile and tablet, side by side from `lg`.
 */
export function AuthPageLayout({ title, intro, children }: AuthPageLayoutProps): JSX.Element {
  return (
    <section className="mx-auto grid max-w-7xl gap-10 px-5 py-10 md:px-8 md:py-16 lg:grid-cols-2 lg:gap-16 lg:py-24">
      <div className="flex flex-col justify-end rounded bg-danfo px-6 py-10 sm:px-10 lg:min-h-[28rem] lg:px-12 lg:py-14">
        <h1 className="text-5xl leading-[0.92] text-ink lg:text-7xl">{title}</h1>
        <p className="mt-4 max-w-sm text-xl text-ink/80">{intro}</p>
      </div>
      <div className="w-full max-w-md lg:self-center">{children}</div>
    </section>
  );
}
