import { type JSX } from 'react';
import { Route, Routes } from 'react-router';

import { StorefrontLayout } from '@/features/layout/storefront-layout';
import { CatalogPage } from '@/pages/catalog-page';
import { LandingPage } from '@/pages/landing-page';

function App(): JSX.Element {
  return (
    <Routes>
      <Route element={<StorefrontLayout />}>
        <Route index element={<LandingPage />} />
        <Route path="products" element={<CatalogPage />} />
      </Route>
    </Routes>
  );
}

export default App;
