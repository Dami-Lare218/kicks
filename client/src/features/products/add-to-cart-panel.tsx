import { useState, type JSX } from 'react';
import { useNavigate } from 'react-router';

import type { ProductDetail } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import type { ReturnState } from '@/features/auth/return-path';
import { useAuth } from '@/features/auth/use-auth';
import { useCart } from '@/features/cart/use-cart';
import { ApiError } from '@/lib/api-client';

import { productReturnPath } from './restorable-size';
import { SizePicker } from './size-picker';

interface AddToCartPanelProps {
  product: ProductDetail;
  /** A size restored after login or signup, already checked against this product. */
  initialSize: number | null;
}

type PanelMessage =
  | { kind: 'choose-size' }
  | { kind: 'added'; size: number }
  | { kind: 'error'; text: string }
  | null;

const SIZE_MESSAGE_ID = 'size-message';
const FALLBACK_ERROR = 'Something went wrong. Please try again.';

/**
 * Size selection and "Add to cart". A size is required. Signed-out visitors go
 * to login and come back with their size; signed-in customers add the pair to
 * their saved cart, and the server checks the stock.
 */
export function AddToCartPanel({ product, initialSize }: AddToCartPanelProps): JSX.Element {
  const { status } = useAuth();
  const { addItem, setOpen } = useCart();
  const navigate = useNavigate();
  const [selectedSize, setSelectedSize] = useState<number | null>(initialSize);
  const [message, setMessage] = useState<PanelMessage>(null);
  const [isAdding, setIsAdding] = useState(false);

  const isSoldOut = !product.sizes.some((option) => option.inStock);
  const selected = product.sizes.find((option) => option.size === selectedSize);

  function handleSelect(size: number): void {
    setSelectedSize(size);
    setMessage(null);
  }

  async function handleAddToCart(): Promise<void> {
    if (selectedSize === null) {
      setMessage({ kind: 'choose-size' });
      return;
    }
    if (status !== 'authenticated') {
      const state: ReturnState = { from: productReturnPath(product.slug, selectedSize) };
      void navigate('/login', { state });
      return;
    }

    setIsAdding(true);
    setMessage(null);
    try {
      await addItem({ productId: product.id, size: selectedSize, quantity: 1 });
      setMessage({ kind: 'added', size: selectedSize });
    } catch (error) {
      // A 401 signs the customer out (handled by the cart); anything else is shown here.
      setMessage({
        kind: 'error',
        text: error instanceof ApiError ? error.message : FALLBACK_ERROR,
      });
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {product.sizes.length > 0 ? (
        <SizePicker
          sizes={product.sizes}
          selectedSize={selectedSize}
          onSelect={handleSelect}
          errorId={message?.kind === 'choose-size' ? SIZE_MESSAGE_ID : undefined}
        />
      ) : null}

      <div className="flex flex-col gap-3">
        <Button
          type="button"
          size="lg"
          disabled={isSoldOut || status === 'loading' || isAdding}
          onClick={() => {
            void handleAddToCart();
          }}
          className="h-12 w-full text-base focus-ring sm:w-auto sm:min-w-64 sm:self-start"
        >
          {isSoldOut ? 'Sold out' : isAdding ? 'Adding…' : 'Add to cart'}
        </Button>

        <div aria-live="polite" className="min-h-6 text-sm">
          {message?.kind === 'choose-size' ? (
            <p id={SIZE_MESSAGE_ID} className="font-medium text-ink">
              Choose a size first.
            </p>
          ) : null}
          {message?.kind === 'added' ? (
            <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink">
              <p>
                <span className="font-semibold">Added EU {message.size} to your cart.</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  setOpen(true);
                }}
                className="rounded font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline"
              >
                View cart
              </button>
            </div>
          ) : null}
          {message?.kind === 'error' ? (
            <p role="alert" className="font-medium text-ink">
              {message.text}
            </p>
          ) : null}
          {message === null && selected?.lowStock ? (
            <p className="text-slate">Only a few left in EU {selected.size}.</p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
