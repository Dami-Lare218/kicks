import { type JSX } from 'react';
import { useNavigate } from 'react-router';

import { AdminPage } from '@/features/admin/admin-page';
import { ADMIN_PRODUCTS_PATH } from '@/features/admin/admin-paths';
import { ProductForm } from '@/features/admin/products/product-form';
import { savedNotice } from '@/features/admin/products/saved-notice';

/** `/admin/products/new`: the shared product form, empty. Saving returns to the list. */
export function AdminProductNewPage(): JSX.Element {
  const navigate = useNavigate();

  return (
    <AdminPage title="Add product" back={{ to: ADMIN_PRODUCTS_PATH, label: 'Products' }}>
      <ProductForm
        product={null}
        onSaved={(saved) => {
          void navigate(ADMIN_PRODUCTS_PATH, { state: savedNotice(saved, true) });
        }}
      />
    </AdminPage>
  );
}
