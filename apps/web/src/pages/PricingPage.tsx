import {
  Alert,
  Badge,
  Button,
  Card,
  PricingCard,
  SkeletonBlock,
  buttonVariants,
  cn,
} from '@regina/ui';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ResourceConfigurator } from '../components/ResourceConfigurator';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { getRouteMeta } from '../lib/brand';
import { useV2Catalog } from '../lib/catalog-adapter';
import { useDocumentMeta } from '../lib/seo';

export function PricingPage() {
  const meta = getRouteMeta('/pricing');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/pricing',
  });

  const { products } = useCatalogue();
  const v2Catalog = useV2Catalog();
  const [showAllVpsTiers, setShowAllVpsTiers] = React.useState(false);

  React.useEffect(() => {
    trackEvent('pricing_view', { path: '/pricing' });
  }, []);

  const visiblePlans = showAllVpsTiers ? v2Catalog.plans : v2Catalog.corePlans;

  return (
    <div className="df-container py-12 lg:py-16">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="mint">V2 Simulation Catalogue · GBP (£)</Badge>
          <Badge variant="neutral">No live charges</Badge>
        </div>
        <h1 className="df-display text-[#F3F9F7]">
          Transparent VPS pricing in pounds sterling
        </h1>
        <p className="df-measure text-base leading-relaxed text-[#BDD1D6] sm:text-lg">
          Cloud VPS capacities and monthly rates below are read directly from the active V2
          simulation catalogue. Proposed V1 early-access services (Dedicated, GPU, Android Build,
          and Private Cloud) are listed separately below.
        </p>
      </div>

      {/* SECTION 1: LIVE V2 CATALOGUE PLANS */}
      <section aria-labelledby="v2-vps-heading" className="mt-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="df-tag text-[#80F1CC]">01 / V2 Simulation Catalogue</p>
            <h2 id="v2-vps-heading" className="df-h2 text-[#F3F9F7]">
              Cloud VPS Plans
            </h2>
          </div>
          {v2Catalog.status === 'ready' && v2Catalog.additionalPlans.length > 0 && (
            <Button
              type="button"
              variant="outline"
              aria-expanded={showAllVpsTiers}
              onClick={() => setShowAllVpsTiers((prev) => !prev)}
            >
              {showAllVpsTiers ? 'Show 3 core tiers' : `Show all ${v2Catalog.plans.length} tiers`}
              {showAllVpsTiers ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </Button>
          )}
        </div>

        {/* Loading skeleton */}
        {v2Catalog.status === 'loading' && (
          <div
            className="mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1200px]:gap-6"
            aria-busy="true"
            aria-label="Loading V2 VPS pricing"
          >
            {[0, 1, 2].map((i) => (
              <Card key={i} className="space-y-4 p-6">
                <SkeletonBlock className="h-6 w-28" />
                <SkeletonBlock className="h-14 w-full" />
                <SkeletonBlock className="h-28 w-full" />
                <SkeletonBlock className="h-12 w-full" />
              </Card>
            ))}
          </div>
        )}

        {/* API unavailable + explicit retry */}
        {v2Catalog.status === 'error' && (
          <Alert variant="error" className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">Cloud VPS catalogue temporarily unavailable</p>
                <p className="mt-1 text-sm text-[#FECACA]">
                  {v2Catalog.error} Retry to fetch verified V2 capacities and GBP pricing.
                </p>
              </div>
            </div>
            <Button type="button" variant="secondary" onClick={v2Catalog.retry}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry catalogue
            </Button>
          </Alert>
        )}

        {/* V2 Plans Grid */}
        {v2Catalog.status === 'ready' && (
          <div
            className={cn(
              'mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1200px]:gap-6',
              visiblePlans.length <= 3 ? 'min-[900px]:grid-cols-3' : 'min-[900px]:grid-cols-2 min-[1200px]:grid-cols-4',
            )}
          >
            {visiblePlans.map((plan) => (
              <PricingCard
                key={plan.id}
                name={plan.name}
                tagline={`${plan.primaryLocationLabel} · ${plan.hetznerServerType.toUpperCase()}`}
                badge={plan.recommended ? 'Popular' : 'V2 Simulation'}
                badgeVariant={plan.recommended ? 'mint' : 'neutral'}
                highlighted={plan.recommended}
                priceLabel={plan.monthlyPriceLabel}
                priceSuffix="/ month"
                totalNote={`Server + managed stack (${plan.managedStackLabel}): ${plan.totalWithManagedLabel}/mo`}
                summaryRows={[
                  { label: 'vCPU & RAM', value: `${plan.vcpu} vCPU · ${plan.ramGb} GB` },
                  { label: 'NVMe Storage', value: `${plan.diskGb} GB SSD` },
                  { label: 'Automated backups', value: `+${plan.backupLabel} / mo` },
                  { label: 'Dedicated IPv4', value: `+${plan.ipv4Label} / mo` },
                  { label: 'Price version', value: plan.priceVersion },
                ]}
                action={
                  <div className="flex flex-col gap-2">
                    <Link
                      to={`/dashboard?plan=${encodeURIComponent(plan.slug)}`}
                      onClick={() =>
                        trackEvent('plan_selected', {
                          product_slug: 'cloud-vps',
                          plan_slug: plan.slug,
                        })
                      }
                      className={cn(
                        buttonVariants({
                          variant: plan.recommended ? 'primary' : 'secondary',
                          size: 'md',
                        }),
                        'w-full',
                      )}
                    >
                      Plan {plan.name}
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                    <Link
                      to={`/waitlist?product=cloud-vps&plan=${encodeURIComponent(plan.slug)}`}
                      className="inline-flex min-h-10 items-center justify-center text-xs font-semibold text-[#BDD1D6] underline-offset-4 hover:text-[#80F1CC] hover:underline"
                    >
                      Register waitlist interest instead
                    </Link>
                  </div>
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: V1 PROPOSED SERVICES (EXPLICITLY DISTINGUISHED) */}
      <section aria-labelledby="v1-services-heading" className="mt-16 border-t border-[#335058] pt-12">
        <div className="space-y-2">
          <p className="df-tag text-[#FFCD88]">02 / V1 Early-Access Proposals (Pre-Launch)</p>
          <h2 id="v1-services-heading" className="df-h2 text-[#F3F9F7]">
            Proposed UK &amp; EU services outside the VPS simulator
          </h2>
          <p className="df-measure text-sm text-[#BDD1D6]">
            These experimental tariffs validate early-access demand only and are distinct from the
            V2 simulated Cloud VPS catalogue above. Hourly GPU usage is always tracked separately
            from monthly compute.
          </p>
        </div>

        <div className="mt-6 overflow-x-auto rounded-[18px] border border-[#42606A] bg-[#112A32]">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#42606A] bg-[#0B2027] font-mono text-xs uppercase tracking-wider text-[#80F1CC]">
                <th className="px-5 py-4 font-bold">Service</th>
                <th className="px-5 py-4 font-bold">Status</th>
                <th className="px-5 py-4 font-bold">Proposed Rate (GBP)</th>
                <th className="px-5 py-4 font-bold">Audience</th>
                <th className="px-5 py-4 font-bold">Next step</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#335058] text-[#F3F9F7]">
              {products.map((prod) => {
                const isV2Simulated = prod.slug === 'cloud-vps';
                return (
                  <tr key={prod.id} className="hover:bg-[#173640]/70">
                    <td className="px-5 py-4 font-semibold">{prod.name}</td>
                    <td className="px-5 py-4">
                      <Badge variant={isV2Simulated ? 'mint' : 'warn'}>
                        {isV2Simulated ? 'V2 Simulated' : 'V1 Proposed'}
                      </Badge>
                    </td>
                    <td className="df-tabular px-5 py-4 font-mono font-bold text-[#80F1CC]">
                      {prod.price_display}
                    </td>
                    <td className="px-5 py-4 text-[#BDD1D6]">{prod.target_audience}</td>
                    <td className="px-5 py-4">
                      <Link
                        to={`/products/${prod.slug}`}
                        className="inline-flex min-h-10 items-center gap-1 font-semibold text-[#80F1CC] hover:text-[#F3F9F7] hover:underline"
                      >
                        Details
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: V1 INTERACTIVE CAPACITY ESTIMATOR */}
      <section
        id="configurator"
        aria-labelledby="configurator-heading"
        className="mt-16 border-t border-[#335058] pt-12"
      >
        <div className="mb-8 space-y-2">
          <p className="df-tag text-[#80F1CC]">03 / V1 Custom Capacity Estimator</p>
          <h2 id="configurator-heading" className="df-h2 text-[#F3F9F7]">
            Build a custom early-access specification
          </h2>
          <p className="df-measure text-sm text-[#BDD1D6]">
            Estimate custom CPU, RAM, NVMe, GPU, and transfer combinations and save your proposal
            to the V1 early-access waitlist. Rates are verified server-side on save.
          </p>
        </div>
        <ResourceConfigurator />
      </section>
    </div>
  );
}
