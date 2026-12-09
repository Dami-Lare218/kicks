import { type JSX } from 'react';
import { Link } from 'react-router';

import type { Cart } from '@kicks/shared';

import { Button, buttonVariants } from '@/components/ui/button';
import {
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { formatPrice } from '@/lib/format-price';
import { cn } from '@/lib/utils';

import { CartDrawerSkeleton } from './cart-drawer-skeleton';
import { CartLine } from './cart-line';
import { useCart } from './use-cart';

function pairsLabel(count: number): string {
  return count === 1 ? '1 pair' : `${String(count)} pairs`;
}

function CartSummary({ cart, onCheckout }: { cart: Cart; onCheckout: () => void }): JSX.Element {
  return (
    <SheetFooter className="border-t border-border px-5 py-5 md:px-6">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-base text-ink">
          Subtotal <span className="text-slate">({pairsLabel(cart.itemCount)})</span>
        </p>
        <p className="text-xl font-semibold text-ink tabular-nums">{formatPrice(cart.subtotal)}</p>
      </div>
      <p className="text-sm text-slate">Delivery and payment are chosen at checkout.</p>
      {cart.hasIssues ? (
        <>
          <p id="checkout-blocked" className="text-sm font-medium text-ink">
            Some items can&apos;t be bought as they are. Update or remove them to check out.
          </p>
          <Button
            type="button"
            size="lg"
            disabled
            className="h-12 w-full text-base focus-ring"
            aria-describedby="checkout-blocked"
          >
            Checkout
          </Button>
        </>
      ) : (
        <Link
          to="/checkout"
          onClick={onCheckout}
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 w-full text-base focus-ring')}
        >
          Checkout
        </Link>
      )}
    </SheetFooter>
  );
}

/** The cart drawer's contents: loading, error, empty or the lines and summary. */
export function CartDrawer(): JSX.Element {
  const { status, cart, pairCount, retry, setOpen } = useCart();
  const hasItems = cart !== null && cart.items.length > 0;

  return (
    <SheetContent closeLabel="Close cart">
      <SheetHeader className="px-5 pt-6 pr-16 pb-5 md:px-6">
        <SheetTitle className="text-4xl leading-none text-ink">Your cart</SheetTitle>
        <SheetDescription>
          {hasItems
            ? `${pairsLabel(pairCount)} saved to your account.`
            : 'Your saved shoes, sizes and quantities.'}
        </SheetDescription>
      </SheetHeader>

      <div className="flex-1 overflow-y-auto border-t border-border px-5 py-5 md:px-6">
        {status === 'loading' ? <CartDrawerSkeleton /> : null}

        {status === 'error' ? (
          <div role="alert" className="flex flex-col items-start gap-4">
            <p className="text-xl font-semibold text-ink">We couldn&apos;t load your cart.</p>
            <p className="text-base text-slate">Check your connection, then try again.</p>
            <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
              Try again
            </Button>
          </div>
        ) : null}

        {status === 'ready' && !hasItems ? (
          <div className="flex flex-col items-start gap-4">
            <p className="text-xl font-semibold text-ink">Your cart is empty</p>
            <p className="text-base text-slate">
              Pick a shoe and a size, and it will wait here for you.
            </p>
            <Link
              to="/products"
              onClick={() => {
                setOpen(false);
              }}
              className="inline-flex h-12 items-center rounded bg-ink px-6 text-base font-medium text-paper focus-ring hover:bg-ink/85"
            >
              Shop shoes
            </Link>
          </div>
        ) : null}

        {status === 'ready' && hasItems ? (
          <ul aria-label="Items in your cart" className="flex flex-col">
            {cart.items.map((item) => (
              <CartLine key={`${item.productId}:${String(item.size)}`} item={item} />
            ))}
          </ul>
        ) : null}
      </div>

      {status === 'ready' && hasItems ? (
        <CartSummary
          cart={cart}
          onCheckout={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </SheetContent>
  );
}
