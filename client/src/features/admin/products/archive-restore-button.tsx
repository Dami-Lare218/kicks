import { useState, type JSX, type RefObject } from 'react';

import type { AdminProduct } from '@kicks/shared';

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

import { archiveAdminProduct, restoreAdminProduct } from './admin-products-api';

const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';
const NOT_FOUND_MESSAGE = "This product doesn't exist any more. Close this and reload the list.";

/** What the button needs to know about the product. Table rows and loaded products both fit. */
interface ArchivableProduct {
  id: string;
  name: string;
  archived: boolean;
}

interface ArchiveRestoreButtonProps {
  product: ArchivableProduct;
  /** Called with the server's copy of the product once the change is saved. */
  onDone: (product: AdminProduct, action: 'archived' | 'restored') => void;
  /** On the edit page: unsaved changes are replaced once the product reloads. */
  discardsChanges?: boolean;
  /** Where focus goes when the dialog closes; by default, back to the button. */
  finalFocus?: RefObject<HTMLElement | null>;
  className?: string;
}

function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return UNEXPECTED_ERROR_MESSAGE;
  }
  return error.status === 404 ? NOT_FOUND_MESSAGE : error.message;
}

/**
 * Archive (active products) or Restore (archived ones), each confirmed in an
 * alert dialog that says what will happen. Archiving hides a product; nothing
 * is ever deleted, and past orders keep their own copy of the product.
 * While the request runs the dialog can't be closed or confirmed again.
 */
export function ArchiveRestoreButton({
  product,
  onDone,
  discardsChanges = false,
  finalFocus,
  className,
}: ArchiveRestoreButtonProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isArchive = !product.archived;
  const verb = isArchive ? 'Archive' : 'Restore';

  function handleOpenChange(nextOpen: boolean): void {
    // Escape, an outside press or Cancel can't close the dialog mid-request.
    if (isPending) {
      return;
    }
    setOpen(nextOpen);
    if (nextOpen) {
      setError(null);
    }
  }

  async function confirm(): Promise<void> {
    if (isPending) {
      return;
    }
    setIsPending(true);
    setError(null);
    try {
      const saved = isArchive
        ? await archiveAdminProduct(product.id)
        : await restoreAdminProduct(product.id);
      setOpen(false);
      onDone(saved, isArchive ? 'archived' : 'restored');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsPending(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogTrigger
        render={
          <Button variant="outline" className={cn('h-10 px-4 text-base focus-ring', className)} />
        }
      >
        {verb}
        <span className="sr-only"> {product.name}</span>
      </AlertDialogTrigger>
      <AlertDialogContent
        {...(finalFocus ? { finalFocus } : {})}
        className="max-w-[calc(100%-2.5rem)] gap-5 p-6 data-[size=default]:max-w-[calc(100%-2.5rem)] data-[size=default]:sm:max-w-md"
      >
        <AlertDialogHeader className="gap-3">
          <AlertDialogTitle className="font-sans text-xl font-semibold break-words text-ink">
            {verb} {product.name}?
          </AlertDialogTitle>
          <AlertDialogDescription
            render={<div />}
            className="flex flex-col gap-2 text-left text-base text-slate"
          >
            {isArchive ? (
              <>
                <p>
                  It&apos;s hidden from the store and can&apos;t be bought, including from
                  customers&apos; carts.
                </p>
                <p>Past orders keep its name, price and photo. You can restore it at any time.</p>
              </>
            ) : (
              <p>It goes back on sale in the store with its current sizes, stock and photos.</p>
            )}
            {discardsChanges ? (
              <p>Unsaved changes on this page will be replaced with the saved product.</p>
            ) : null}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <AlertDialogFooter className="-mx-6 -mb-6 border-border bg-paper px-6 py-4">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={isPending}
            onClick={() => {
              handleOpenChange(false);
            }}
            className="h-11 px-5 text-base focus-ring"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={isPending}
            onClick={() => {
              void confirm();
            }}
            className="h-11 px-5 text-base focus-ring"
          >
            {isPending ? `${isArchive ? 'Archiving' : 'Restoring'}…` : `${verb} product`}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
