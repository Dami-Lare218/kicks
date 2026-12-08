import { useState, type JSX } from 'react';
import { useNavigate } from 'react-router';

import type { ProductDetail } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import type { ReturnState } from '@/features/auth/return-path';
import { useAuth } from '@/features/auth/use-auth';

import { productReturnPath } from './restorable-size';
import { SizePicker } from './size-picker';

interface AddToCartPanelProps {
  product: ProductDetail;
  /** A size restored after login or signup, already checked against this product. */
  initialSize: number | null;
}

type PanelMessage = 'choose-size' | 'cart-coming-soon' | null;

const SIZE_MESSAGE_ID = 'size-message';

/**
 * Size selection and "Add to cart". A size is required. Signed-out visitors go
 * to login and come back with their size; signed-in customers see that the cart
 * is coming soon (the cart itself is built in feat/cart, so nothing is sent).
 */
export function AddToCartPanel({ product, initialSize }: AddToCartPanelProps): JSX.Element {
  const { status } = useAuth();
  const navigate = useNavigate();
  const [selectedSize, setSelectedSize] = useState<number | null>(initialSize);
  const [message, setMessage] = useState<PanelMessage>(null);

  const isSoldOut = !product.sizes.some((option) => option.inStock);
  const selected = product.sizes.find((option) => option.size === selectedSize);

  function handleSelect(size: number): void {
    setSelectedSize(size);
    setMessage(null);
  }

  function handleAddToCart(): void {
    if (selectedSize === null) {
      setMessage('choose-size');
      return;
    }
    if (status !== 'authenticated') {
      const state: ReturnState = { from: productReturnPath(product.slug, selectedSize) };
      void navigate('/login', { state });
      return;
    }
    setMessage('cart-coming-soon');
  }

  return (
    <div className="flex flex-col gap-6">
      {product.sizes.length > 0 ? (
        <SizePicker
          sizes={product.sizes}
          selectedSize={selectedSize}
          onSelect={handleSelect}
          errorId={message === 'choose-size' ? SIZE_MESSAGE_ID : undefined}
        />
      ) : null}

      <div className="flex flex-col gap-3">
        <Button
          type="button"
          size="lg"
          disabled={isSoldOut || status === 'loading'}
          onClick={handleAddToCart}
          className="h-12 w-full text-base focus-ring sm:w-auto sm:min-w-64 sm:self-start"
        >
          {isSoldOut ? 'Sold out' : 'Add to cart'}
        </Button>

        <div aria-live="polite" className="min-h-6 text-sm">
          {message === 'choose-size' ? (
            <p id={SIZE_MESSAGE_ID} className="font-medium text-ink">
              Choose a size first.
            </p>
          ) : null}
          {message === 'cart-coming-soon' && selected ? (
            <p role="status" className="text-ink">
              <span className="font-semibold">Cart is coming soon.</span> We&apos;ve noted EU{' '}
              {selected.size} for when it opens.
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
