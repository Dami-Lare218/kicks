import { LogOut, Menu } from 'lucide-react';
import { useState, type JSX } from 'react';
import { Link, NavLink, Outlet } from 'react-router';

import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { useAuth } from '@/features/auth/use-auth';
import { UserMenu } from '@/features/auth/user-menu';
import { cn } from '@/lib/utils';

import { ADMIN_PRODUCTS_PATH } from './admin-paths';

/** Admin sections. Orders and statistics join this list when they are built. */
const ADMIN_NAV = [{ to: ADMIN_PRODUCTS_PATH, label: 'Products' }] as const;

const STORE_PATH = '/';

/** The storefront header's link style, so both areas read as one Kicks. */
const HEADER_LINK =
  'rounded px-1 py-2 text-base font-medium text-ink underline-offset-8 focus-ring hover:underline';

const SHEET_LINK =
  'block rounded py-3 text-xl font-medium text-ink underline-offset-8 focus-ring hover:underline';

/** The Kicks wordmark with a Danfo "Admin" label, like the shoebox label on the hero. */
function AdminWordmark(): JSX.Element {
  return (
    <Link to={ADMIN_PRODUCTS_PATH} className="flex items-center gap-2 rounded focus-ring">
      <span className="font-display text-[1.75rem] leading-none font-extrabold text-ink [font-stretch:75%]">
        Kicks
      </span>
      <span className="inline-flex h-6 items-center rounded bg-danfo px-1.5 text-sm font-medium text-ink">
        Admin
      </span>
    </Link>
  );
}

/** Below `md`: the admin sections, the store link and the account, in a Sheet. */
function AdminMobileMenu(): JSX.Element {
  const [isOpen, setOpen] = useState(false);
  const { user, logOut } = useAuth();
  const close = (): void => {
    setOpen(false);
  };

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" className="size-10 p-0 text-ink focus-ring md:hidden" />}
        aria-label="Open admin menu"
      >
        <Menu aria-hidden="true" className="size-6" />
      </SheetTrigger>
      <SheetContent closeLabel="Close admin menu">
        <SheetHeader className="px-5 pt-6 pr-16 pb-5">
          <SheetTitle className="text-4xl leading-none text-ink">Admin</SheetTitle>
          {user ? (
            <SheetDescription className="truncate">Signed in as {user.email}</SheetDescription>
          ) : null}
        </SheetHeader>
        <nav aria-label="Admin" className="border-t border-border px-5 py-3">
          {ADMIN_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={close}
              className={({ isActive }) => cn(SHEET_LINK, isActive && 'underline decoration-2')}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="flex flex-col items-start gap-1 border-t border-border px-5 py-3">
          <Link to={STORE_PATH} onClick={close} className={SHEET_LINK}>
            View store
          </Link>
          <Button
            variant="ghost"
            onClick={logOut}
            className="-ml-2 h-12 gap-2 px-2 text-xl font-medium text-ink focus-ring"
          >
            <LogOut aria-hidden="true" className="size-5" />
            Log out
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function AdminHeader(): JSX.Element {
  return (
    <header className="border-b border-border bg-paper">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-6 px-5 md:px-8">
        <div className="flex items-center gap-8">
          <AdminWordmark />
          <nav aria-label="Admin" className="hidden md:block">
            <ul className="flex items-center gap-6">
              {ADMIN_NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      cn(HEADER_LINK, isActive && 'underline decoration-2')
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="hidden items-center gap-6 md:flex">
          <Link to={STORE_PATH} className={HEADER_LINK}>
            View store
          </Link>
          <UserMenu />
        </div>
        <AdminMobileMenu />
      </div>
    </header>
  );
}

/**
 * The `/admin` frame: its own header (no cart, no storefront footer) and the
 * admin page below it. Rendered only inside `RequireAdmin`.
 */
export function AdminLayout(): JSX.Element {
  return (
    <div className="flex min-h-svh flex-col bg-paper">
      <a
        href="#main"
        className="sr-only rounded bg-paper px-3 py-2 text-sm font-medium text-ink focus-ring focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <AdminHeader />
      <main id="main" className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
