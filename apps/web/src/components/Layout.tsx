import { BrandMark, buttonVariants, cn } from '@regina/ui';
import { Menu, X } from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';

const NAV_ITEMS = [
  { label: 'Products', to: '/products' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Infrastructure', to: '/infrastructure' },
  { label: 'About', to: '/about' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { earlyAccessBanner, experiment } = useCatalogue();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const location = useLocation();

  React.useEffect(() => {
    setMobileOpen(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
    trackEvent('page_view', {
      path: location.pathname,
      experiment_key: experiment?.experiment_key ?? null,
      experiment_variant: experiment?.variant_key ?? null,
    });
  }, [location.pathname, experiment?.experiment_key, experiment?.variant_key]);

  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#080C14] text-[#F8FAFC]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-[#22D3EE] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#080C14]"
      >
        Skip to main content
      </a>

      {/* Pre-launch transparency strip */}
      <div className="border-b border-[#1E293B] bg-[#0B111E] px-4 py-2 text-center text-xs text-[#CBD5E1]">
        <span className="inline-flex items-center gap-2">
          <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
          <span>{earlyAccessBanner}</span>
        </span>
      </div>

      {/* Primary Header */}
      <header className="sticky top-0 z-40 border-b border-[#22D3EE]/30 bg-[#080C14]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-2.5 rounded-xl px-1 py-1 text-lg font-bold tracking-tight text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
          >
            <BrandMark />
            <span>Regina Cloud</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'rounded-xl px-3.5 py-2 text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]',
                    isActive
                      ? 'bg-[#111827] text-[#22D3EE]'
                      : 'text-[#CBD5E1] hover:bg-[#111827]/70 hover:text-[#F8FAFC]',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/waitlist"
              className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'ml-3')}
            >
              Join Waitlist
            </Link>
            <Link
              to="/dashboard"
              className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'ml-1.5')}
            >
              Create Server
            </Link>
          </nav>

          <button
            type="button"
            className="inline-flex items-center justify-center rounded-xl border border-[#33415E] p-2 text-[#F8FAFC] hover:bg-[#111827] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE] md:hidden"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileOpen && (
          <nav
            id="mobile-nav"
            aria-label="Mobile navigation"
            className="border-t border-[#1E293B] bg-[#0B111E] px-4 py-4 md:hidden"
          >
            <div className="flex flex-col gap-2">
              {NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'rounded-xl px-3.5 py-2.5 text-sm font-medium',
                      isActive ? 'bg-[#111827] text-[#22D3EE]' : 'text-[#E2E8F0] hover:bg-[#111827]',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <Link
                to="/waitlist"
                className={cn(buttonVariants({ variant: 'secondary', size: 'md' }), 'mt-2 w-full')}
              >
                Join Waitlist
              </Link>
              <Link
                to="/dashboard"
                className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full')}
              >
                Create Server
              </Link>
            </div>
          </nav>
        )}
      </header>

      <main id="main-content" className="flex-1">
        {children}
      </main>

      <footer className="border-t border-[#1E293B] bg-[#060A11]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <Link to="/" className="inline-flex items-center gap-2.5 text-base font-bold text-[#F8FAFC]">
                <BrandMark />
                <span>Regina Cloud</span>
              </Link>
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#CBD5E1]">
                Independent early-access validation programme for UK &amp; European cloud infrastructure.
                All plans, pricing in GBP, and UK regions are proposed pre-launch offers—no payment,
                binding reservation, or live server provisioning takes place on this site.
              </p>
              <p className="mt-3 text-xs text-[#94A3B8]">
                Current pilot website hosted in Nuremberg, Germany. London and UK regions are proposed
                for launch subject to validated demand.
              </p>
            </div>

            <div className="md:col-span-3">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Proposed Products
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
                <li>
                  <Link to="/products/cloud-vps" className="hover:text-[#F8FAFC]">
                    Cloud VPS
                  </Link>
                </li>
                <li>
                  <Link to="/products/dedicated-servers" className="hover:text-[#F8FAFC]">
                    Dedicated Servers
                  </Link>
                </li>
                <li>
                  <Link to="/products/gpu-cloud" className="hover:text-[#F8FAFC]">
                    GPU Cloud
                  </Link>
                </li>
                <li>
                  <Link to="/products/android-build-cloud" className="hover:text-[#F8FAFC]">
                    Android Build Cloud
                  </Link>
                </li>
                <li>
                  <Link to="/products/private-cloud" className="hover:text-[#F8FAFC]">
                    Private Cloud
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Platform
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
                <li>
                  <Link to="/pricing" className="hover:text-[#F8FAFC]">
                    Pricing &amp; Configurator
                  </Link>
                </li>
                <li>
                  <Link to="/infrastructure" className="hover:text-[#F8FAFC]">
                    Infrastructure
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-[#F8FAFC]">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/waitlist" className="hover:text-[#F8FAFC]">
                    Join Waitlist
                  </Link>
                </li>
              </ul>
            </div>

            <div className="md:col-span-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
                Trust &amp; Privacy
              </h2>
              <ul className="mt-3 space-y-2 text-sm text-[#CBD5E1]">
                <li>
                  <Link to="/privacy" className="hover:text-[#F8FAFC]">
                    Privacy Notice (UK GDPR)
                  </Link>
                </li>
                <li>
                  <a href="/api/v1/openapi.json" className="hover:text-[#F8FAFC]">
                    OpenAPI Specification
                  </a>
                </li>
                <li>
                  <Link to="/admin" className="hover:text-[#F8FAFC]">
                    Validation Panel
                  </Link>
                </li>
                <li>
                  <Link to="/admin/integrations" className="hover:text-[#F8FAFC]">
                    Admin Integrations (V2)
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#1E293B] pt-6 text-xs text-[#94A3B8] sm:flex-row sm:items-center">
            <p>© {new Date().getFullYear()} Regina Cloud · Early-Access Commercial Validation</p>
            <p>Currency: GBP (£) · Privacy Notice v2026-12-v1</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
