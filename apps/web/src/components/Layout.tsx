import { Alert, Logo, buttonVariants, cn } from '@regina/ui';
import { Menu, WifiOff, X } from 'lucide-react';
import * as React from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { BRAND_NAME } from '../lib/brand';

const NAV_ITEMS = [
  { label: 'Products', to: '/products' },
  { label: 'Pricing', to: '/pricing' },
  { label: 'Sign in', to: '/auth?mode=login' },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { experiment, privacyNoticeVersion } = useCatalogue();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [isOffline, setIsOffline] = React.useState(false);
  const location = useLocation();
  const menuButtonRef = React.useRef<HTMLButtonElement>(null);
  const drawerCloseRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    setDrawerOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    trackEvent('page_view', {
      path: location.pathname,
      experiment_key: experiment?.experiment_key ?? null,
      experiment_variant: experiment?.variant_key ?? null,
    });
  }, [location.pathname, experiment?.experiment_key, experiment?.variant_key]);

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncOnline = () => setIsOffline(!window.navigator.onLine);
    syncOnline();
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  React.useEffect(() => {
    if (!drawerOpen) return;
    const frame = window.requestAnimationFrame(() => {
      drawerCloseRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setDrawerOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [drawerOpen]);

  const closeDrawerAndRestoreFocus = () => {
    setDrawerOpen(false);
    window.requestAnimationFrame(() => {
      menuButtonRef.current?.focus();
    });
  };

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#07191F] text-[#F3F9F7]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[10px] focus:bg-[#80F1CC] focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-[#07191F]"
      >
        Skip to main content
      </a>

      {/* Persistent Simulation Transparency Bar */}
      <div className="border-b border-[#335058] bg-[#0B2027] py-2">
        <div className="df-container flex flex-wrap items-center justify-between gap-2 text-xs text-[#BDD1D6]">
          <span className="inline-flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#80F1CC]" aria-hidden="true" />
            <strong className="df-tag text-[#80F1CC]">Simulation only</strong>
            <span className="hidden sm:inline">
              · Proposed UK &amp; European plans in GBP. No card required and no live servers
              provisioned.
            </span>
          </span>
          <Link
            to="/waitlist"
            className="font-semibold text-[#80F1CC] underline underline-offset-4 hover:text-[#F3F9F7]"
          >
            Early-access waitlist
          </Link>
        </div>
      </div>

      {/* Offline Connection Alert */}
      {isOffline && (
        <div className="df-container pt-3">
          <Alert variant="warn" className="flex items-center gap-3">
            <WifiOff className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>
              You appear to be offline. Live GBP pricing, waitlist submission, and simulation
              requests require a network connection.
            </span>
          </Alert>
        </div>
      )}

      {/* Primary Header */}
      <header className="sticky top-0 z-40 border-b border-[#335058] bg-[#07191F]/95 backdrop-blur-md">
        <div className="df-container flex h-[72px] items-center justify-between gap-4">
          <Link
            to="/"
            aria-label={`${BRAND_NAME} home`}
            className="inline-flex min-h-12 items-center rounded-[10px] px-1"
          >
            <Logo size={30} brandName={BRAND_NAME} tone="dark" />
          </Link>

          {/* Desktop nav (>= 900px per Section 03 breakpoint) */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-2 min-[900px]:flex"
          >
            {NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  cn(
                    'inline-flex min-h-12 items-center rounded-[10px] px-4 text-[15px] font-semibold transition-colors motion-reduce:transition-none',
                    isActive
                      ? 'bg-[#112A32] text-[#80F1CC]'
                      : 'text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
            <Link
              to="/auth?mode=register"
              className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'ml-2')}
            >
              Get started free
            </Link>
          </nav>

          {/* Compact mobile/tablet drawer button (< 900px) */}
          <button
            ref={menuButtonRef}
            type="button"
            className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-[10px] border border-[#42606A] bg-[#112A32] text-[#F3F9F7] hover:border-[#80F1CC] min-[900px]:hidden"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={drawerOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setDrawerOpen((prev) => !prev)}
          >
            {drawerOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Accessible Navigation Drawer (320px–899px) */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#030B0E]/80 backdrop-blur-xs min-[900px]:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeDrawerAndRestoreFocus();
          }}
        >
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="df-drawer-enter df-safe-bottom flex h-full w-full max-w-xs flex-col justify-between border-r border-[#42606A] bg-[#0B2027] p-5 shadow-2xl"
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between border-b border-[#335058] pb-4">
                <Logo size={26} brandName={BRAND_NAME} tone="dark" />
                <button
                  ref={drawerCloseRef}
                  type="button"
                  onClick={closeDrawerAndRestoreFocus}
                  aria-label="Close navigation menu"
                  className="inline-flex min-h-12 min-w-12 items-center justify-center rounded-[10px] border border-[#42606A] bg-[#112A32] text-[#F3F9F7]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-col gap-2">
                {NAV_ITEMS.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'inline-flex min-h-12 items-center rounded-[10px] px-4 text-base font-semibold',
                        isActive
                          ? 'bg-[#173640] text-[#80F1CC]'
                          : 'text-[#F3F9F7] hover:bg-[#112A32]',
                      )
                    }
                  >
                    {item.label}
                  </NavLink>
                ))}
                <Link
                  to="/infrastructure"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-12 items-center rounded-[10px] px-4 text-base font-semibold text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]"
                >
                  Infrastructure
                </Link>
                <Link
                  to="/about"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-12 items-center rounded-[10px] px-4 text-base font-semibold text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]"
                >
                  About
                </Link>
                <Link
                  to="/waitlist"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex min-h-12 items-center rounded-[10px] px-4 text-base font-semibold text-[#BDD1D6] hover:bg-[#112A32] hover:text-[#F3F9F7]"
                >
                  Join Waitlist
                </Link>
              </div>
            </div>

            <div className="space-y-3 border-t border-[#335058] pt-4">
              <Link
                to="/auth?mode=register"
                onClick={() => setDrawerOpen(false)}
                className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full')}
              >
                Get started free
              </Link>
              <p className="text-xs text-[#BDD1D6]">
                Free account · No card required · Simulation only.
              </p>
            </div>
          </nav>
        </div>
      )}

      <main id="main-content" className="flex-1">
        {children}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#335058] bg-[#051216]">
        <div className="df-container py-12">
          <div className="grid grid-cols-1 gap-10 min-[900px]:grid-cols-12">
            <div className="space-y-4 min-[900px]:col-span-5">
              <Link to="/" className="inline-flex min-h-12 items-center">
                <Logo size={28} brandName={BRAND_NAME} tone="dark" />
              </Link>
              <p className="df-measure text-sm leading-relaxed text-[#BDD1D6]">
                Cloud server planner and early-access validation workspace for UK &amp; European
                developers. All GBP prices and server plans operate in Simulation mode—no payment
                card, binding reservation, or live server provisioning occurs on this site.
              </p>
              <p className="text-xs text-[#8FAAB1]">
                Pilot website hosted in Nuremberg, Germany. London and wider UK/EU regions are
                proposed for launch subject to validated early-access demand.
              </p>
            </div>

            <div className="min-[900px]:col-span-3">
              <h2 className="df-tag text-[#80F1CC]">Services</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#BDD1D6]">
                <li>
                  <Link to="/products/cloud-vps" className="hover:text-[#F3F9F7] hover:underline">
                    Cloud VPS (Simulation)
                  </Link>
                </li>
                <li>
                  <Link
                    to="/products/dedicated-servers"
                    className="hover:text-[#F3F9F7] hover:underline"
                  >
                    Dedicated Servers (Proposed)
                  </Link>
                </li>
                <li>
                  <Link to="/products/gpu-cloud" className="hover:text-[#F3F9F7] hover:underline">
                    GPU Cloud (Proposed)
                  </Link>
                </li>
                <li>
                  <Link
                    to="/products/android-build-cloud"
                    className="hover:text-[#F3F9F7] hover:underline"
                  >
                    Android Build Cloud (Proposed)
                  </Link>
                </li>
                <li>
                  <Link
                    to="/products/private-cloud"
                    className="hover:text-[#F3F9F7] hover:underline"
                  >
                    Private Cloud (Proposed)
                  </Link>
                </li>
              </ul>
            </div>

            <div className="min-[900px]:col-span-2">
              <h2 className="df-tag text-[#80F1CC]">Platform</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#BDD1D6]">
                <li>
                  <Link to="/pricing" className="hover:text-[#F3F9F7] hover:underline">
                    Pricing &amp; Calculator
                  </Link>
                </li>
                <li>
                  <Link to="/dashboard" className="hover:text-[#F3F9F7] hover:underline">
                    Plan a Server
                  </Link>
                </li>
                <li>
                  <Link to="/infrastructure" className="hover:text-[#F3F9F7] hover:underline">
                    Infrastructure
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-[#F3F9F7] hover:underline">
                    About
                  </Link>
                </li>
                <li>
                  <Link to="/waitlist" className="hover:text-[#F3F9F7] hover:underline">
                    Join Waitlist
                  </Link>
                </li>
              </ul>
            </div>

            <div className="min-[900px]:col-span-2">
              <h2 className="df-tag text-[#80F1CC]">Governance</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#BDD1D6]">
                <li>
                  <Link to="/privacy" className="hover:text-[#F3F9F7] hover:underline">
                    Privacy Notice (UK GDPR)
                  </Link>
                </li>
                <li>
                  <Link to="/auth" className="hover:text-[#F3F9F7] hover:underline">
                    Sign In (Demo)
                  </Link>
                </li>
                <li>
                  <a href="/api/v1/openapi.json" className="hover:text-[#F3F9F7] hover:underline">
                    OpenAPI Specification
                  </a>
                </li>
                <li>
                  <Link to="/admin" className="hover:text-[#F3F9F7] hover:underline">
                    Validation Panel
                  </Link>
                </li>
                <li>
                  <Link to="/admin/integrations" className="hover:text-[#F3F9F7] hover:underline">
                    Admin Integrations
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-[#335058] pt-6 text-xs text-[#8FAAB1] sm:flex-row sm:items-center">
            <p>
              © {new Date().getFullYear()} {BRAND_NAME} · Simulation &amp; Early-Access Validation
            </p>
            <p>Currency: GBP (£) · Locale: en-GB · Privacy Notice {privacyNoticeVersion}</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
