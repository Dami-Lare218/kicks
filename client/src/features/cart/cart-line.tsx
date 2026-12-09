import { Footprints } from 'lucide-react';
import { type JSX } from 'react';
import { Link } from 'react-router';

import { MAX_LINE_QUANTITY, type CartItem } from '@kicks/shared';

import { formatPrice } from '@/lib/format-price';
import { cn } from '@/lib/utils';

import { cartLineKey } from './cart-context';
import { QuantityStepper } from './quantity-stepper';
import { useCart } from './use-cart';

interface CartLineProps {
  item: CartItem;
}

/** What to tell the customer about a line, without ever giving a stock count. */
function lineNote(item: CartItem): { text: string; isProblem: boolean } | null {
  switch (item.status) {
    case 'unavailable':
      return { text: 'This shoe is no longer available. Remove it to check out.', isProblem: true };
    case 'sold-out':
      return {
        text: `EU ${String(item.size)} is sold out. Remove it to check out.`,
        isProblem: true,
      };
    case 'exceeds-stock':
      return {
        text: `We don't have that many in EU ${String(item.size)} any more. Lower the quantity.`,
        isProblem: true,
      };
    case 'available':
      if (!item.canIncrease) {
        return {
          text:
            item.quantity >= MAX_LINE_QUANTITY
              ? `You can have up to ${String(MAX_LINE_QUANTITY)} pairs of one size.`
              : `That's all we have in EU ${String(item.size)}.`,
          isProblem: false,
        };
      }
      return item.lowStock ? { text: 'Only a few left.', isProblem: false } : null;
  }
}

/** One line in the cart drawer: photo, name, size, price, quantity and Remove. */
export function CartLine({ item }: CartLineProps): JSX.Element {
  const { isUpdating, updatingKey, lineError, updateQuantity, removeItem, setOpen } = useCart();
  const key = cartLineKey(item);
  const name = item.product?.name ?? 'Unavailable shoe';
  const itemLabel = `${name}, EU ${String(item.size)}`;
  const note = lineNote(item);
  const error = lineError?.key === key ? lineError.message : null;
  const isBuyable = item.status === 'available' || item.status === 'exceeds-stock';
  // Pairs in a checkout whose payment is in progress can't be lowered or removed.
  const isHeld = item.heldQuantity > 0;

  return (
    <li
      aria-busy={updatingKey === key}
      className="flex gap-4 border-b border-border py-5 first:pt-0 last:border-b-0"
    >
      <div
        className={cn(
          'size-20 shrink-0 overflow-hidden rounded bg-shelf',
          !isBuyable && 'opacity-50 grayscale',
        )}
      >
        {item.product?.imageUrl ? (
          <img
            src={item.product.imageUrl}
            alt=""
            width={160}
            height={160}
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-slate/40">
            <Footprints aria-hidden="true" className="size-8" strokeWidth={1.25} />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            {item.product ? (
              <Link
                to={`/products/${item.product.slug}`}
                onClick={() => {
                  setOpen(false);
                }}
                className="truncate rounded text-base font-semibold text-ink underline-offset-4 focus-ring hover:underline"
              >
                {name}
              </Link>
            ) : (
              <p className="truncate text-base font-semibold text-slate">{name}</p>
            )}
            <p className="text-sm text-slate tabular-nums">EU {item.size}</p>
            {isBuyable && item.unitPrice !== null && item.quantity > 1 ? (
              <p className="text-sm text-slate tabular-nums">{formatPrice(item.unitPrice)} each</p>
            ) : null}
          </div>
          {isBuyable ? (
            <p className="shrink-0 text-base font-semibold text-ink tabular-nums">
              {formatPrice(item.lineTotal)}
            </p>
          ) : null}
        </div>

        {note ? (
          <p className={cn('text-sm', note.isProblem ? 'font-medium text-ink' : 'text-slate')}>
            {note.text}
          </p>
        ) : null}

        {isHeld && item.heldOrderId ? (
          <p className="text-sm text-ink">
            {item.heldQuantity === 1
              ? '1 pair is in a payment in progress.'
              : `${String(item.heldQuantity)} pairs are in a payment in progress.`}{' '}
            <Link
              to={`/checkout/confirmation/${encodeURIComponent(item.heldOrderId)}`}
              onClick={() => {
                setOpen(false);
              }}
              className="rounded font-medium underline underline-offset-4 focus-ring hover:no-underline"
            >
              Check payment
            </Link>
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          {isBuyable ? (
            <QuantityStepper
              quantity={item.quantity}
              itemLabel={itemLabel}
              canDecrease={item.quantity > Math.max(1, item.heldQuantity)}
              canIncrease={item.canIncrease}
              disabled={isUpdating}
              onChange={(quantity) => {
                void updateQuantity(item, quantity);
              }}
            />
          ) : (
            <span />
          )}
          {isHeld ? null : (
            <button
              type="button"
              aria-label={`Remove ${itemLabel}`}
              disabled={isUpdating}
              onClick={() => {
                void removeItem(item);
              }}
              className="rounded px-1 py-2 text-sm font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline disabled:pointer-events-none disabled:text-slate/50"
            >
              Remove
            </button>
          )}
        </div>

        {error ? (
          <p role="alert" className="text-sm font-medium text-ink">
            {error}
          </p>
        ) : null}
      </div>
    </li>
  );
}
