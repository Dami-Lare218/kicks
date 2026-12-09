import { createContext } from 'react';

import type { AddCartItemInput, Cart, CartItem } from '@kicks/shared';

/** `idle` when nobody is signed in; `loading` while the cart is fetched. */
export type CartStatus = 'idle' | 'loading' | 'ready' | 'error';

/** A message for one cart line, for example after a change was refused. */
export interface CartLineError {
  key: string;
  message: string;
}

export interface CartContextValue {
  status: CartStatus;
  cart: Cart | null;
  /** Every pair in the cart, whether or not it can be bought right now. */
  pairCount: number;
  isOpen: boolean;
  setOpen: (open: boolean) => void;
  /** Loads the cart again, for example after an error. */
  retry: () => void;
  /** Fetches the latest cart in the background, for example after checkout. */
  refresh: () => Promise<void>;
  /** True while a change is being saved; cart controls are disabled meanwhile. */
  isUpdating: boolean;
  /** The line being changed, if any. */
  updatingKey: string | null;
  lineError: CartLineError | null;
  /** Rejects with an `ApiError` the caller can show (for example a `409` stock message). */
  addItem: (input: AddCartItemInput) => Promise<void>;
  updateQuantity: (item: CartItem, quantity: number) => Promise<void>;
  removeItem: (item: CartItem) => Promise<void>;
}

export const CartContext = createContext<CartContextValue | null>(null);

/** Identifies a cart line: one product in one size. */
export function cartLineKey(item: Pick<CartItem, 'productId' | 'size'>): string {
  return `${item.productId}:${String(item.size)}`;
}
