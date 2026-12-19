import { type JSX, type ReactNode } from 'react';
import { Outlet } from 'react-router';

import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

interface StorefrontLayoutProps {
  /** Content to show instead of the matched route, such as the admin "no access" page. */
  children?: ReactNode;
}

export function StorefrontLayout({ children }: StorefrontLayoutProps): JSX.Element {
  return (
    <div className="flex min-h-svh flex-col bg-paper">
      <a
        href="#main"
        className="sr-only rounded bg-paper px-3 py-2 text-sm font-medium text-ink focus-ring focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="flex-1">
        {children ?? <Outlet />}
      </main>
      <SiteFooter />
    </div>
  );
}
