import { use } from 'react';

import { CartContext, type CartContextValue } from './cart-context';

/** The cart state and actions. Must be used inside `CartProvider`. */
export function useCart(): CartContextValue {
  const context = use(CartContext);
  if (!context) {
    throw new Error('useCart must be used inside CartProvider');
  }
  return context;
}
