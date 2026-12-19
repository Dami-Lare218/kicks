import { Check } from 'lucide-react';
import { useRef, useState, type JSX } from 'react';
import { useNavigate, useParams } from 'react-router';

import { Button } from '@/components/ui/button';
import { AdminPage } from '@/features/admin/admin-page';
import { ADMIN_PRODUCTS_PATH } from '@/features/admin/admin-paths';
import { toAdminProductsPath } from '@/features/admin/products/admin-products-query';
import { ArchiveRestoreButton } from '@/features/admin/products/archive-restore-button';
import { ProductForm } from '@/features/admin/products/product-form';
import { savedNotice } from '@/features/admin/products/saved-notice';
import { useAdminProduct } from '@/features/admin/products/use-admin-product';
import { OrderStatusBadge } from '@/features/orders/order-status-badge';

const BACK = { to: ADMIN_PRODUCTS_PATH, label: 'Products' };
const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

function EditFormSkeleton(): JSX.Element {
  return (
    <div role="status" className="flex max-w-3xl flex-col gap-5">
      <span className="sr-only">Loading the product…</span>
      <div aria-hidden="true" className="flex flex-col gap-5 border-t border-border pt-8">
        <div className={`h-6 w-24 ${PULSE}`} />
        <div className={`h-11 w-full ${PULSE}`} />
        <div className={`h-11 w-2/3 ${PULSE}`} />
        <div className={`h-32 w-full ${PULSE}`} />
      </div>
    </div>
  );
}

/**
 * `/admin/products/:productId/edit`: the shared product form, filled from the
 * server. After a save conflict, Reload fetches the latest version and the
 * form starts again from it.
 */
export function AdminProductEditPage(): JSX.Element {
  const { productId = '' } = useParams();
  const navigate = useNavigate();
  const { status, product, loadKey, reload, replace } = useAdminProduct(productId);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  if (status === 'not-found') {
    return (
      <AdminPage title="We can't find that product" back={BACK}>
        <p className="max-w-md text-base text-slate">
          It may have been removed, or the link is wrong. Go back to the product list to find it.
        </p>
      </AdminPage>
    );
  }

  if (status === 'error') {
    return (
      <AdminPage title="Edit product" back={BACK}>
        <div role="alert" className="flex flex-col items-start gap-4 border-t border-border py-16">
          <h2 className="text-xl font-semibold text-ink">We couldn&apos;t load this product.</h2>
          <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
          <Button variant="outline" size="lg" onClick={reload} className="focus-ring">
            Try again
          </Button>
        </div>
      </AdminPage>
    );
  }

  if (status === 'loading' || !product) {
    return (
      <AdminPage title="Edit product" back={BACK}>
        <EditFormSkeleton />
      </AdminPage>
    );
  }

  return (
    <AdminPage
      title={product.name}
      back={BACK}
      actions={
        <>
          {product.archived ? <OrderStatusBadge label="Archived" tone="closed" /> : null}
          <ArchiveRestoreButton
            product={product}
            discardsChanges
            finalFocus={noticeRef}
            className="h-11 px-5"
            onDone={(saved, action) => {
              setNotice(
                action === 'archived'
                  ? `${saved.name} archived. It's hidden from the store.`
                  : `${saved.name} restored. It's back on sale in the store.`,
              );
              // Archiving moves the revision on, so the form starts again from this copy.
              replace(saved);
            }}
          />
        </>
      }
    >
      <div
        ref={noticeRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className="max-w-3xl rounded outline-none empty:hidden"
      >
        {notice ? (
          <p className="flex items-center gap-2 rounded bg-danfo px-4 py-3 text-base font-medium text-ink">
            <Check aria-hidden="true" className="size-5 shrink-0" />
            {notice}
          </p>
        ) : null}
      </div>
      {product.archived ? (
        <p className="max-w-3xl text-base text-slate">
          This product is archived, so it&apos;s hidden from the store. Changes you save here stay
          hidden until it&apos;s restored.
        </p>
      ) : null}
      <ProductForm
        key={`${loadKey}|${String(product.revision)}`}
        product={product}
        onReload={reload}
        onSaved={(saved) => {
          void navigate(toAdminProductsPath(saved.archived ? 'archived' : 'active'), {
            state: savedNotice(saved, false),
          });
        }}
      />
    </AdminPage>
  );
}
