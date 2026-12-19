import { Check, Plus } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import type { AdminProduct, AdminProductStatus } from '@kicks/shared';

import { Button, buttonVariants } from '@/components/ui/button';
import { AdminPage } from '@/features/admin/admin-page';
import { ADMIN_NEW_PRODUCT_PATH } from '@/features/admin/admin-paths';
import { parseAdminProductStatus } from '@/features/admin/products/admin-products-query';
import { ProductStatusFilter } from '@/features/admin/products/product-status-filter';
import { ProductTable } from '@/features/admin/products/product-table';
import { ProductTableSkeleton } from '@/features/admin/products/product-table-skeleton';
import { ProductsEmptyState } from '@/features/admin/products/products-empty-state';
import { readSavedNotice } from '@/features/admin/products/saved-notice';
import { useAdminProducts } from '@/features/admin/products/use-admin-products';
import { cn } from '@/lib/utils';

const COUNT_NOUN: Record<AdminProductStatus, [string, string]> = {
  active: ['active product', 'active products'],
  archived: ['archived product', 'archived products'],
  all: ['product', 'products'],
};

function countLabel(filter: AdminProductStatus, count: number): string {
  const [one, many] = COUNT_NOUN[filter];
  return `${String(count)} ${count === 1 ? one : many}`;
}

/** `/admin/products`: every product with its stock and status. The filter lives in the URL. */
export function AdminProductsPage(): JSX.Element {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  // Set by the add and edit pages; changing the filter is a new navigation, which clears it.
  const savedNotice = readSavedNotice(location.state);
  const filter = parseAdminProductStatus(searchParams);
  const { status, products, errorMessage, reload } = useAdminProducts(filter);
  // An archive or restore result, kept for the filter it happened under.
  const [actionNotice, setActionNotice] = useState<{
    filter: AdminProductStatus;
    text: string;
  } | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);
  const notice = actionNotice?.filter === filter ? actionNotice.text : savedNotice;

  function handleArchiveChange(product: AdminProduct, action: 'archived' | 'restored'): void {
    setActionNotice({
      filter,
      text:
        action === 'archived'
          ? `${product.name} archived. It's hidden from the store.`
          : `${product.name} restored. It's back on sale in the store.`,
    });
    // The server is the source of truth: the product moves between the filters on reload.
    reload();
  }

  return (
    <AdminPage
      title="Products"
      actions={
        <Link
          to={ADMIN_NEW_PRODUCT_PATH}
          className={cn(buttonVariants({ size: 'lg' }), 'h-11 gap-2 px-5 text-base focus-ring')}
        >
          <Plus aria-hidden="true" className="size-5" />
          Add product
        </Link>
      }
    >
      <div className="flex flex-col gap-6">
        {/*
         * After a save, archive or restore: Danfo for a good outcome, as on the order
         * confirmation panel. Focus lands here when the dialog closes, because the
         * product's row may have left the list.
         */}
        <div
          ref={noticeRef}
          tabIndex={-1}
          role="status"
          aria-live="polite"
          className="rounded outline-none empty:hidden"
        >
          {notice ? (
            <p className="flex items-center gap-2 rounded bg-danfo px-4 py-3 text-base font-medium text-ink">
              <Check aria-hidden="true" className="size-5 shrink-0" />
              {notice}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <ProductStatusFilter value={filter} />
          <p className="min-h-6 text-sm text-slate" aria-live="polite">
            {status === 'success' ? countLabel(filter, products.length) : null}
          </p>
        </div>

        {status === 'loading' ? (
          <div role="status">
            <span className="sr-only">Loading products…</span>
            <ProductTableSkeleton />
          </div>
        ) : null}

        {status === 'error' ? (
          <div
            role="alert"
            className="flex flex-col items-start gap-4 border-t border-border py-16"
          >
            <h2 className="text-xl font-semibold text-ink">We couldn&apos;t load products.</h2>
            <p className="max-w-md text-base text-slate">
              {errorMessage ?? 'Check your connection, then try again.'}
            </p>
            <Button variant="outline" size="lg" onClick={reload} className="focus-ring">
              Try again
            </Button>
          </div>
        ) : null}

        {status === 'success' && products.length === 0 ? (
          <ProductsEmptyState filter={filter} />
        ) : null}

        {status === 'success' && products.length > 0 ? (
          <ProductTable
            products={products}
            onArchiveChange={handleArchiveChange}
            focusAfterAction={noticeRef}
          />
        ) : null}
      </div>
    </AdminPage>
  );
}
