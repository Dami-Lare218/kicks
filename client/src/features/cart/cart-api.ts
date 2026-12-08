import type { AddCartItemInput, Cart, CartResult } from '@kicks/shared';

import { apiRequest } from '@/lib/api-client';

function itemPath(productId: string, size: number): string {
  return `/cart/items/${encodeURIComponent(productId)}/${encodeURIComponent(String(size))}`;
}

/** The signed-in customer's cart. */
export async function fetchCart(signal?: AbortSignal): Promise<Cart> {
  const { cart } = await apiRequest<CartResult>('/cart', signal ? { signal } : {});
  return cart;
}

/** Adds pairs of one product in one size; returns the updated cart. */
export async function addCartItemRequest(input: AddCartItemInput): Promise<Cart> {
  const { cart } = await apiRequest<CartResult>('/cart/items', { method: 'POST', body: input });
  return cart;
}

/** Sets the quantity of one cart line; returns the updated cart. */
export async function updateCartItemRequest(
  productId: string,
  size: number,
  quantity: number,
): Promise<Cart> {
  const { cart } = await apiRequest<CartResult>(itemPath(productId, size), {
    method: 'PATCH',
    body: { quantity },
  });
  return cart;
}

/** Removes one cart line; returns the updated cart. */
export async function removeCartItemRequest(productId: string, size: number): Promise<Cart> {
  const { cart } = await apiRequest<CartResult>(itemPath(productId, size), { method: 'DELETE' });
  return cart;
}
