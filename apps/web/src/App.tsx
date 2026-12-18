import * as React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { CatalogueProvider } from './context/CatalogueContext';
import { HomePage } from './pages/HomePage';

const ProductsPage = React.lazy(() =>
  import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage })),
);
const ProductDetailPage = React.lazy(() =>
  import('./pages/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage })),
);
const AndroidBuildCloudPage = React.lazy(() =>
  import('./pages/AndroidBuildCloudPage').then((m) => ({ default: m.AndroidBuildCloudPage })),
);
const PricingPage = React.lazy(() =>
  import('./pages/PricingPage').then((m) => ({ default: m.PricingPage })),
);
const InfrastructurePage = React.lazy(() =>
  import('./pages/InfrastructurePage').then((m) => ({ default: m.InfrastructurePage })),
);
const AboutPage = React.lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage })),
);
const WaitlistPage = React.lazy(() =>
  import('./pages/WaitlistPage').then((m) => ({ default: m.WaitlistPage })),
);
const PrivacyPage = React.lazy(() =>
  import('./pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })),
);
const AdminMetricsPage = React.lazy(() =>
  import('./pages/AdminMetricsPage').then((m) => ({ default: m.AdminMetricsPage })),
);

function RouteFallback() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-20 text-center text-sm text-[#94A3B8]">
      Loading page...
    </div>
  );
}

export function AppRoutes() {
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
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </React.Suspense>
      </Layout>
    </CatalogueProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
