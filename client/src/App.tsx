import { type JSX } from 'react';
import { Route, Routes } from 'react-router';

import { StorefrontLayout } from '@/features/layout/storefront-layout';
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
    </Routes>
  );
}

export default App;
