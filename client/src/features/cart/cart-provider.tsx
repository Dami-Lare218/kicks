import { useCallback, useEffect, useMemo, useState, type JSX, type ReactNode } from 'react';

import type { AddCartItemInput, Cart, CartItem } from '@kicks/shared';

import { useAuth } from '@/features/auth/use-auth';
import { ApiError } from '@/lib/api-client';

import {
  addCartItemRequest,
  fetchCart,
  removeCartItemRequest,
  updateCartItemRequest,
} from './cart-api';
import {
  CartContext,
  cartLineKey,
  type CartContextValue,
  type CartLineError,
  type CartStatus,
} from './cart-context';

interface SettledCart {
  /** Which signed-in user and load attempt this result belongs to. */
  key: string;
  status: Exclude<CartStatus, 'idle' | 'loading'>;
  cart: Cart | null;
}

const FALLBACK_ERROR = 'Something went wrong. Please try again.';

/**
 * Loads the signed-in customer's cart from the server and keeps it in step with
 * every change. The server's response is the only source of prices and totals.
 * Signing out clears the cart from memory; it stays saved on the server.
 */
export function CartProvider({ children }: { children: ReactNode }): JSX.Element {
  const { status: authStatus, user, logOut } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<SettledCart | null>(null);
  /** The user whose drawer is open, so signing out (or in as someone else) closes it. */
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [updatingKey, setUpdatingKey] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [lineError, setLineError] = useState<(CartLineError & { userId: string }) | null>(null);

  const userId = authStatus === 'authenticated' && user ? user.id : null;
  const requestKey = userId ? `${userId}|${String(attempt)}` : null;

  useEffect(() => {
    if (!requestKey) {
      return;
    }
    const controller = new AbortController();

    async function load(key: string): Promise<void> {
      try {
        const cart = await fetchCart(controller.signal);
        setSettled({ key, status: 'ready', cart });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        if (error instanceof ApiError && error.status === 401) {
          logOut();
          return;
        }
        setSettled({ key, status: 'error', cart: null });
      }
    }

    void load(requestKey);
    return () => {
      controller.abort();
    };
  }, [requestKey, logOut]);

  const setOpen = useCallback(
    (open: boolean): void => {
      setOpenFor(open ? userId : null);
    },
    [userId],
  );

  const retry = useCallback((): void => {
    setAttempt((current) => current + 1);
  }, []);

  /** Replaces the cart with the server's latest version for the current load. */
  const applyCart = useCallback(
    (cart: Cart): void => {
      if (requestKey) {
        setSettled({ key: requestKey, status: 'ready', cart });
      }
    },
    [requestKey],
  );

  const refresh = useCallback(async (): Promise<void> => {
    if (!requestKey) {
      return;
    }
    try {
      applyCart(await fetchCart());
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        logOut();
      }
      // Otherwise keep the cart as it was; the next load will catch up.
    }
  }, [requestKey, applyCart, logOut]);

  /** Runs one change at a time and applies the cart it returns. */
  const runChange = useCallback(
    async (key: string | null, change: () => Promise<Cart>): Promise<void> => {
      setIsUpdating(true);
      setUpdatingKey(key);
      setLineError(null);
      try {
        applyCart(await change());
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          logOut();
        }
        throw error;
      } finally {
        setIsUpdating(false);
        setUpdatingKey(null);
      }
    },
    [applyCart, logOut],
  );

  const addItem = useCallback(
    async (input: AddCartItemInput): Promise<void> => {
      await runChange(null, () => addCartItemRequest(input));
    },
    [runChange],
  );

  /** Changes a line in the drawer. A refused change is shown on that line and the cart is refreshed. */
  const changeLine = useCallback(
    async (item: CartItem, change: () => Promise<Cart>): Promise<void> => {
      const key = cartLineKey(item);
      try {
        await runChange(key, change);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          return;
        }
        if (!userId) {
          return;
        }
        setLineError({
          userId,
          key,
          message: error instanceof ApiError ? error.message : FALLBACK_ERROR,
        });
        try {
          applyCart(await fetchCart());
        } catch {
          // The line message already explains the failure; keep the cart as it was.
        }
      }
    },
    [runChange, applyCart, userId],
  );

  const updateQuantity = useCallback(
    async (item: CartItem, quantity: number): Promise<void> => {
      await changeLine(item, () => updateCartItemRequest(item.productId, item.size, quantity));
    },
    [changeLine],
  );

  const removeItem = useCallback(
    async (item: CartItem): Promise<void> => {
      await changeLine(item, () => removeCartItemRequest(item.productId, item.size));
    },
    [changeLine],
  );

  const value = useMemo<CartContextValue>(() => {
    let status: CartStatus = 'idle';
    let cart: Cart | null = null;
    if (requestKey) {
      const current = settled?.key === requestKey ? settled : null;
      status = current ? current.status : 'loading';
      cart = current?.cart ?? null;
    }
    const pairCount = cart ? cart.items.reduce((sum, item) => sum + item.quantity, 0) : 0;

    return {
      status,
      cart,
      pairCount,
      isOpen: userId !== null && openFor === userId,
      setOpen,
      retry,
      refresh,
      isUpdating,
      updatingKey,
      lineError:
        lineError && lineError.userId === userId
          ? { key: lineError.key, message: lineError.message }
          : null,
      addItem,
      updateQuantity,
      removeItem,
    };
  }, [
    requestKey,
    settled,
    userId,
    openFor,
    setOpen,
    retry,
    refresh,
    isUpdating,
    updatingKey,
    lineError,
    addItem,
    updateQuantity,
    removeItem,
  ]);

  return <CartContext value={value}>{children}</CartContext>;
}
