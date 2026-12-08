import { type JSX } from 'react';
import { Link, NavLink } from 'react-router';

import { UserMenu } from '@/features/auth/user-menu';
import { CartButton } from '@/features/cart/cart-button';
import { cn } from '@/lib/utils';

export function SiteHeader(): JSX.Element {
  return (
    <header className="border-b border-border bg-paper">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
        <Link
          to="/"
          className="rounded font-display text-[1.75rem] leading-none font-extrabold text-ink [font-stretch:75%] focus-ring"
        >
          Kicks
        </Link>
        <div className="flex items-center gap-4 sm:gap-6">
          <nav aria-label="Main">
            <NavLink
              to="/products"
              className={({ isActive }) =>
                cn(
                  'rounded px-1 py-2 text-base font-medium text-ink underline-offset-8 focus-ring hover:underline',
                  isActive && 'underline decoration-2',
                )
              }
            >
              Shop
            </NavLink>
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <CartButton />
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
