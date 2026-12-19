import { type JSX } from 'react';
import { Navigate, Route, Routes } from 'react-router';

import { AdminLayout } from '@/features/admin/admin-layout';
import { ADMIN_PRODUCTS_PATH } from '@/features/admin/admin-paths';
import { RequireAdmin } from '@/features/admin/require-admin';
import { StorefrontLayout } from '@/features/layout/storefront-layout';
import { AdminProductEditPage } from '@/pages/admin/admin-product-edit-page';
import { AdminProductNewPage } from '@/pages/admin/admin-product-new-page';
import { AdminProductsPage } from '@/pages/admin/admin-products-page';
import { CatalogPage } from '@/pages/catalog-page';
import { CheckoutPage } from '@/pages/checkout-page';
import { LandingPage } from '@/pages/landing-page';
import { LoginPage } from '@/pages/login-page';
import { OrderConfirmationPage } from '@/pages/order-confirmation-page';
import { OrderDetailPage } from '@/pages/order-detail-page';
import { OrdersPage } from '@/pages/orders-page';
import { ProductDetailPage } from '@/pages/product-detail-page';
import { SignupPage } from '@/pages/signup-page';

function App(): JSX.Element {
  return (
    <Routes>
      <Route element={<StorefrontLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="products" element={<CatalogPage />} />
        <Route path="products/:slug" element={<ProductDetailPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="checkout/confirmation/:orderId" element={<OrderConfirmationPage />} />
        <Route path="account/orders" element={<OrdersPage />} />
        <Route path="account/orders/:orderId" element={<OrderDetailPage />} />
      </Route>
      <Route
        path="admin"
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route index element={<Navigate to={ADMIN_PRODUCTS_PATH} replace />} />
        <Route path="products" element={<AdminProductsPage />} />
        <Route path="products/new" element={<AdminProductNewPage />} />
        <Route path="products/:productId/edit" element={<AdminProductEditPage />} />
        <Route path="*" element={<Navigate to={ADMIN_PRODUCTS_PATH} replace />} />
      </Route>
    </Routes>
  );
}

export default App;
