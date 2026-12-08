import { ShoppingBag } from 'lucide-react';
import { type JSX } from 'react';

import { Sheet, SheetTrigger } from '@/components/ui/sheet';
import { useAuth } from '@/features/auth/use-auth';

import type { CartStatus } from './cart-context';
import { CartDrawer } from './cart-drawer';
import { useCart } from './use-cart';

function cartLabel(status: CartStatus, pairCount: number): string {
  if (status !== 'ready') {
    return 'Cart';
  }
  if (pairCount === 0) {
    return 'Cart, empty';
  }
  return pairCount === 1 ? 'Cart, 1 item' : `Cart, ${String(pairCount)} items`;
}

/**
 * The header bag for signed-in customers: the number of pairs in the cart, and
 * the cart drawer it opens. Signed-out visitors see nothing here.
 */
export function CartButton(): JSX.Element | null {
  const { status: authStatus } = useAuth();
  const { status, pairCount, isOpen, setOpen } = useCart();

  if (authStatus === 'loading') {
    // Reserve the button's space while the stored session is checked, so the header doesn't shift.
    return <span aria-hidden="true" className="block size-10" />;
  }
  if (authStatus !== 'authenticated') {
    return null;
  }

  return (
    <Sheet open={isOpen} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label={cartLabel(status, pairCount)}
        className="relative inline-flex size-10 items-center justify-center rounded text-ink focus-ring hover:bg-shelf"
      >
        <ShoppingBag aria-hidden="true" className="size-5" />
        {status === 'ready' && pairCount > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded bg-danfo px-1 text-xs font-semibold text-ink tabular-nums"
          >
            {pairCount > 99 ? '99+' : pairCount}
          </span>
        ) : null}
      </SheetTrigger>
      <CartDrawer />
    </Sheet>
  );
}
