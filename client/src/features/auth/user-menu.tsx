import { ChevronDown, CircleUserRound, LayoutDashboard, LogOut, Package } from 'lucide-react';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ADMIN_PATH } from '@/features/admin/admin-paths';
import { ORDERS_PATH } from '@/features/orders/order-labels';

import { useAuth } from './use-auth';

/** Shown in the header: the signed-in user's menu, or a "Log in" link. */
export function UserMenu(): JSX.Element {
  const { status, user, logOut } = useAuth();

  if (status === 'loading') {
    // Reserve the trigger's space while the stored session is checked, so the header doesn't shift.
    return <span aria-hidden="true" className="block h-10 w-24" />;
  }

  if (!user) {
    return (
      <Link
        to="/login"
        className="rounded px-1 py-2 text-base font-medium text-ink underline-offset-8 focus-ring hover:underline"
      >
        Log in
      </Link>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            className="h-10 gap-1.5 px-2 text-base font-medium text-ink focus-ring"
          />
        }
      >
        <CircleUserRound aria-hidden="true" className="size-5" />
        <span className="max-w-[7rem] truncate sm:max-w-[10rem]">
          <span className="sr-only">Account menu for </span>
          {user.name}
        </span>
        <ChevronDown aria-hidden="true" className="size-4 text-slate" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-2">
            <span className="truncate text-sm font-medium text-ink">{user.name}</span>
            <span className="truncate text-sm font-normal text-slate">{user.email}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {/* Display only: the server checks the admin role on every admin request. */}
        {user.role === 'admin' ? (
          <DropdownMenuItem
            render={<Link to={ADMIN_PATH} />}
            className="gap-2 px-2 py-2 text-base text-ink"
          >
            <LayoutDashboard aria-hidden="true" />
            Admin
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          render={<Link to={ORDERS_PATH} />}
          className="gap-2 px-2 py-2 text-base text-ink"
        >
          <Package aria-hidden="true" />
          My orders
        </DropdownMenuItem>
        <DropdownMenuItem onClick={logOut} className="gap-2 px-2 py-2 text-base text-ink">
          <LogOut aria-hidden="true" />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
