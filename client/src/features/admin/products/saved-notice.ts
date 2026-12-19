import type { AdminProduct } from '@kicks/shared';

/** Router state the product list reads to confirm a save (`aria-live`). */
export interface SavedNoticeState {
  notice: string;
}

/** e.g. `Lagos Pacer added.` / `Changes to Lagos Pacer saved.` */
export function savedNotice(product: AdminProduct, wasCreated: boolean): SavedNoticeState {
  return {
    notice: wasCreated ? `${product.name} added.` : `Changes to ${product.name} saved.`,
  };
}

/** The notice in router state, or null. */
export function readSavedNotice(state: unknown): string | null {
  if (typeof state !== 'object' || state === null || !('notice' in state)) {
    return null;
  }
  return typeof state.notice === 'string' ? state.notice : null;
}
