import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { Route, Routes, StaticRouter } from 'react-router-dom';
import { Layout } from './components/Layout';
import { CatalogueProvider } from './context/CatalogueContext';
import {
  BRAND_NAME,
  NOT_FOUND_META,
  OG_HOME_IMAGE_ALT,
  OG_HOME_IMAGE_PATH,
  OG_LOCALE,
  PRIVATE_ROUTES_META,
  PUBLIC_CANONICAL_ROUTES,
  buildVerifiedJsonLd,
} from './lib/brand';
import { AboutPage } from './pages/AboutPage';
import { AdminIntegrationsPage } from './pages/AdminIntegrationsPage';
import { AdminMetricsPage } from './pages/AdminMetricsPage';
import { AndroidBuildCloudPage } from './pages/AndroidBuildCloudPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { InfrastructurePage } from './pages/InfrastructurePage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PricingPage } from './pages/PricingPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
import { ProductsPage } from './pages/ProductsPage';
import { WaitlistPage } from './pages/WaitlistPage';

export {
  BRAND_NAME,
  NOT_FOUND_META,
  OG_HOME_IMAGE_ALT,
  OG_HOME_IMAGE_PATH,
  OG_LOCALE,
  PRIVATE_ROUTES_META,
  PUBLIC_CANONICAL_ROUTES,
  buildVerifiedJsonLd,
};

function RouteFallback() {
  return (
    <div className="df-container py-20 text-center text-sm text-[#BDD1D6]" role="status">
      Loading page...
    </div>
  );
}

function StaticApp() {
  return (
    <CatalogueProvider>
      <Layout>
        <React.Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/android-build-cloud" element={<AndroidBuildCloudPage />} />
            <Route path="/products/:slug" element={<ProductDetailPage />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/infrastructure" element={<InfrastructurePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/waitlist" element={<WaitlistPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/admin" element={<AdminMetricsPage />} />
            <Route path="/admin/integrations" element={<AdminIntegrationsPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </React.Suspense>
      </Layout>
    </CatalogueProvider>
  );
}

export function renderRoute(urlPath: string): string {
  return renderToString(
    <React.StrictMode>
      <StaticRouter location={urlPath}>
        <StaticApp />
      </StaticRouter>
    </React.StrictMode>,
  );
}
