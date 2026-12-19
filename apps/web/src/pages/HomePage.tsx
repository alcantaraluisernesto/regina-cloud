import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
  Globe2,
  RefreshCw,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { HeroProposalPreview } from '../components/HeroProposalPreview';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useV2Catalog } from '../lib/catalog-adapter';
import { useDocumentMeta } from '../lib/seo';

const WORKFLOW_STEPS = [
  {
    step: '01 / Describe',
    title: 'State your stack and monthly budget',
    description:
      'Enter plain-English requirements (such as Spring Boot, PostgreSQL, Docker, and a £20 ceiling) or pick resources manually without guessing obscure instance codes.',
  },
  {
    step: '02 / Review cost',
    title: 'Inspect specs, add-ons, and immutable GBP total',
    description:
      'Every proposal separates base VPS compute, optional managed stack (+£5.00), backups, and IPv4 so you can see exactly what fits your budget before confirming.',
  },
  {
    step: '03 / Simulate safely',
    title: 'Observe provisioning steps with zero real billing',
    description:
      'Test the full quote, SSH key validation, and background provisioning workflow in Simulation mode. No payment card is charged and no live servers are launched.',
  },
];

const SIMULATION_BOUNDARIES = [
  {
    title: 'No real payments or cards',
    detail:
      'Checkout flows run against a local simulated Stripe adapter. Never enter real bank cards or production API keys in simulation mode.',
  },
  {
    title: 'No live servers provisioned',
    detail:
      'Simulated Hetzner VPS records demonstrate idempotent state transitions, cloud-init hardening templates, and reconciliation without creating real cloud bills.',
  },
  {
    title: 'Transparent regional roadmap',
    detail:
      'This pilot runs in Nuremberg, Germany. London, Manchester, Frankfurt, and Amsterdam are proposed future regions prioritised strictly by waitlist demand.',
  },
  {
    title: 'Zero fabricated metrics or reviews',
    detail:
      'We publish no invented customer testimonials, no synthetic uptime SLAs, and no misleading promotional countdowns ahead of real hardware availability.',
  },
];

const FAQS = [
  {
    q: 'Does planning a server here launch a live machine or charge my card?',
    a: `No. ${BRAND_NAME} currently operates in Simulation mode. Quotes, checkout confirmation, and server provisioning are simulated locally so you can evaluate the workflow and GBP pricing without entering payment credentials.`,
  },
  {
    q: 'What is the difference between the simulation workspace and the early-access waitlist?',
    a: 'They are strictly separated. Creating a simulation workspace account at /auth lets you test server proposals using synthetic test data. Joining the early-access waitlist at /waitlist records your UK/EU hosting demand without creating a workspace account.',
  },
  {
    q: 'Why do Cloud VPS plans show 40 GB, 80 GB, and 160 GB SSD?',
    a: 'All Cloud VPS specifications and GBP tariffs on this page are read directly from the active V2 catalogue (Starter 40 GB, Developer 80 GB, Professional 160 GB, Business 320 GB). Earlier V1 proposed pre-launch services (Dedicated, GPU, Android Build, Private Cloud) are labelled separately.',
  },
  {
    q: 'Where is the platform hosted today, and will UK regions be available?',
    a: 'The current pilot runs in Nuremberg, Germany. London and Manchester (UK), alongside Frankfurt and Amsterdam, are proposed launch regions whose order depends on verified early-access demand.',
  },
  {
    q: 'How is my data handled under UK GDPR?',
    a: 'Waitlist submissions record explicit Privacy Notice consent metadata and optional marketing consent separately. Analytics uses a privacy-preserving first-party endpoint with zero personal data or third-party ad trackers.',
  },
];

export function HomePage() {
  const meta = getRouteMeta('/');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/',
    ogTitle: meta.ogTitle,
    ogDescription: meta.ogDescription,
    includeJsonLd: true,
  });

  const { products } = useCatalogue();
  const v2Catalog = useV2Catalog();
  const [showAdvancedTiers, setShowAdvancedTiers] = React.useState(false);

  const v1ProposedServices = React.useMemo(
    () => products.filter((p) => p.slug !== 'cloud-vps'),
    [products],
  );

  return (
    <div>
      {/* 1. HERO INTERACTIVE PROPOSAL PREVIEW */}
      <HeroProposalPreview plans={v2Catalog.plans} />

      {/* 2. THREE STEPS: REQUEST -> REVIEW -> SIMULATE */}
      <section aria-labelledby="steps-heading" className="border-b border-[#335058] py-12 lg:py-16">
        <div className="df-container">
          <div className="space-y-3">
            <p className="df-tag text-[#80F1CC]">01 / Workflow</p>
            <h2 id="steps-heading" className="df-h2 text-[#F3F9F7]">
              From request to GBP quote on one screen
            </h2>
            <p className="df-measure text-base text-[#BDD1D6]">
              One clear decision per step: describe your workload, inspect every line item, and
              verify budget fit before you confirm.
            </p>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1200px]:gap-6">
            {WORKFLOW_STEPS.map((item) => (
              <Card key={item.step} className="p-6">
                <p className="df-tag text-[#80F1CC]">{item.step}</p>
                <h3 className="df-h3 mt-3 text-[#F3F9F7]">{item.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#BDD1D6]">{item.description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 3. PLAN COMPARISON (HICK-HYMAN: 3 CORE V2 TIERS DEFAULT + ON-DEMAND ADVANCED) */}
      <section aria-labelledby="plans-heading" className="border-b border-[#335058] py-12 lg:py-16">
        <div className="df-container">
          <div className="flex flex-col justify-between gap-4 min-[900px]:flex-row min-[900px]:items-end">
            <div className="space-y-3">
              <p className="df-tag text-[#80F1CC]">02 / Cloud VPS Catalogue (GBP)</p>
              <h2 id="plans-heading" className="df-h2 text-[#F3F9F7]">
                Start with three clear VPS tiers
              </h2>
              <p className="df-measure text-base text-[#BDD1D6]">
                Live capacities and monthly GBP prices loaded from the V2 simulation catalogue.
                Optional managed stack (+£5.00), backups, and IPv4 are shown transparently.
              </p>
            </div>
            <Link
              to="/pricing"
              className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-[#80F1CC] underline-offset-4 hover:text-[#F3F9F7] hover:underline"
            >
              Full pricing &amp; calculator
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          {/* Loading state */}
          {v2Catalog.status === 'loading' && (
            <div
              className="mt-8 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1200px]:gap-6"
              aria-busy="true"
              aria-label="Loading Cloud VPS plans"
            >
              {[0, 1, 2].map((i) => (
                <Card key={i} className="space-y-4 p-6">
                  <SkeletonBlock className="h-6 w-32" />
                  <SkeletonBlock className="h-14 w-full" />
                  <SkeletonBlock className="h-28 w-full" />
                  <SkeletonBlock className="h-12 w-full" />
                </Card>
              ))}
            </div>
          )}

          {/* Error state with Retry */}
          {v2Catalog.status === 'error' && (
            <Alert variant="error" className="mt-8 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">Live V2 VPS catalogue unavailable</p>
                  <p className="mt-1 text-sm text-[#FECACA]">
                    {v2Catalog.error} We do not substitute unverified prices when the catalogue API
                    is unreachable.
                  </p>
                </div>
              </div>
              <Button type="button" variant="secondary" onClick={v2Catalog.retry}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry catalogue
              </Button>
            </Alert>
          )}

          {/* Ready: 3 Core Plans (Starter 40 GB / Developer 80 GB / Professional 160 GB) */}
          {v2Catalog.status === 'ready' && (
            <>
              <div className="mt-8 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3 min-[1200px]:gap-6">
                {v2Catalog.corePlans.map((plan) => (
                  <PricingCard
                    key={plan.id}
                    name={plan.name}
                    tagline={`${plan.primaryLocationLabel} · ${plan.hetznerServerType.toUpperCase()} class`}
                    badge={plan.recommended ? 'Common choice' : 'Simulation'}
                    badgeVariant={plan.recommended ? 'mint' : 'neutral'}
                    highlighted={plan.recommended}
                    priceLabel={plan.monthlyPriceLabel}
                    priceSuffix="/ month (server)"
                    totalNote={`With managed stack (+${plan.managedStackLabel}): ${plan.totalWithManagedLabel} / month · Tax 0% (sim)`}
                    summaryRows={[
                      { label: 'Compute', value: `${plan.vcpu} vCPU · ${plan.ramGb} GB RAM` },
                      { label: 'NVMe SSD', value: `${plan.diskGb} GB SSD` },
                      { label: 'Optional backups', value: `+${plan.backupLabel} / mo` },
                      { label: 'Optional IPv4', value: `+${plan.ipv4Label} / mo` },
                    ]}
                    action={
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
                        Plan with {plan.name}
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    }
                  />
                ))}
              </div>

              {/* Progressive disclosure for Business tier + V1 proposed services */}
              <div className="mt-6">
                <Button
                  type="button"
                  variant="outline"
                  aria-expanded={showAdvancedTiers}
                  aria-controls="advanced-catalogue-panel"
                  onClick={() => setShowAdvancedTiers((prev) => !prev)}
                >
                  <Sliders className="h-4 w-4" aria-hidden="true" />
                  {showAdvancedTiers
                    ? 'Hide Business tier & V1 proposed services'
                    : 'Show Business tier (320 GB) & proposed V1 services'}
                  {showAdvancedTiers ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </Button>

                {showAdvancedTiers && (
                  <div
                    id="advanced-catalogue-panel"
                    className="df-panel-enter mt-6 space-y-8 rounded-[18px] border border-[#335058] bg-[#0B2027] p-6"
                  >
                    {v2Catalog.additionalPlans.length > 0 && (
                      <div>
                        <p className="df-tag text-[#80F1CC]">Additional V2 Simulation Tier</p>
                        <div className="mt-4 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2">
                          {v2Catalog.additionalPlans.map((plan) => (
                            <PricingCard
                              key={plan.id}
                              name={plan.name}
                              tagline={`${plan.primaryLocationLabel} · ${plan.hetznerServerType.toUpperCase()} class`}
                              badge="Simulation"
                              priceLabel={plan.monthlyPriceLabel}
                              priceSuffix="/ month (server)"
                              totalNote={`With managed stack (+${plan.managedStackLabel}): ${plan.totalWithManagedLabel} / month`}
                              summaryRows={[
                                { label: 'Compute', value: `${plan.vcpu} vCPU · ${plan.ramGb} GB RAM` },
                                { label: 'NVMe SSD', value: `${plan.diskGb} GB SSD` },
                                { label: 'Optional backups', value: `+${plan.backupLabel} / mo` },
                              ]}
                              action={
                                <Link
                                  to={`/dashboard?plan=${encodeURIComponent(plan.slug)}`}
                                  className={cn(
                                    buttonVariants({ variant: 'secondary', size: 'md' }),
                                    'w-full',
                                  )}
                                >
                                  Plan with {plan.name}
                                </Link>
                              }
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="df-tag text-[#FFCD88]">
                            V1 Proposed Pre-Launch Services (Early-Access Validation)
                          </p>
                          <p className="mt-1 text-sm text-[#BDD1D6]">
                            These proposed offerings are separate from the V2 Cloud VPS simulator
                            and collect early-access interest only.
                          </p>
                        </div>
                        <Link
                          to="/products"
                          className="text-sm font-semibold text-[#80F1CC] hover:underline"
                        >
                          All products →
                        </Link>
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2">
                        {v1ProposedServices.map((service) => (
                          <Card key={service.id} className="flex flex-col justify-between p-5">
                            <div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-base font-semibold text-[#F3F9F7]">
                                  {service.name}
                                </h3>
                                <Badge variant="warn">V1 Proposed</Badge>
                              </div>
                              <p className="mt-2 text-sm text-[#BDD1D6]">{service.tagline}</p>
                            </div>
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#335058] pt-4">
                              <span className="df-tabular font-mono text-sm font-bold text-[#80F1CC]">
                                {service.price_display}
                              </span>
                              <Link
                                to={`/products/${service.slug}`}
                                className="inline-flex min-h-12 items-center gap-1.5 text-sm font-semibold text-[#F3F9F7] hover:text-[#80F1CC]"
                              >
                                Inspect proposal
                                <ArrowRight className="h-4 w-4" aria-hidden="true" />
                              </Link>
                            </div>
                          </Card>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      {/* 4. SIMULATION LIMITS & INFRASTRUCTURE HONESTY */}
      <section aria-labelledby="limits-heading" className="border-b border-[#335058] py-12 lg:py-16">
        <div className="df-container">
          <div className="grid grid-cols-1 gap-8 min-[900px]:grid-cols-12">
            <div className="space-y-4 min-[900px]:col-span-5">
              <p className="df-tag inline-flex items-center gap-2 text-[#80F1CC]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                03 / Simulation Boundaries
              </p>
              <h2 id="limits-heading" className="df-h2 text-[#F3F9F7]">
                Honest limits before real hardware
              </h2>
              <p className="df-measure text-base text-[#BDD1D6]">
                Every action in the workspace stays inside Simulation mode. You can evaluate costs,
                provisioning steps, and regional priorities without risking an unexpected invoice.
              </p>
              <div className="pt-2">
                <Link
                  to="/infrastructure"
                  className={buttonVariants({ variant: 'secondary', size: 'md' })}
                >
                  <Globe2 className="h-4 w-4" aria-hidden="true" />
                  Read regional roadmap
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:col-span-7">
              {SIMULATION_BOUNDARIES.map((item) => (
                <Card key={item.title} className="p-5">
                  <h3 className="text-base font-semibold text-[#F3F9F7]">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#BDD1D6]">{item.detail}</p>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 5. FAQ */}
      <section aria-labelledby="faq-heading" className="border-b border-[#335058] py-12 lg:py-16">
        <div className="df-container max-w-4xl">
          <div className="space-y-3">
            <p className="df-tag text-[#80F1CC]">04 / Frequently Asked Questions</p>
            <h2 id="faq-heading" className="df-h2 text-[#F3F9F7]">
              Straight answers on pricing and simulation
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-[18px] border border-[#42606A] bg-[#112A32] px-5 py-4 open:border-[#80F1CC]/60"
              >
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-[#F3F9F7]">
                  <span>{item.q}</span>
                  <span
                    className="shrink-0 font-mono text-xl text-[#80F1CC] transition-transform group-open:rotate-45 motion-reduce:transition-none"
                    aria-hidden="true"
                  >
                    +
                  </span>
                </summary>
                <p className="df-measure mt-3 border-t border-[#335058] pt-3 text-sm leading-relaxed text-[#BDD1D6]">
                  {item.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 6. DEDICATED WAITLIST & WORKSPACE CTA (LONG FORM LIVES AT /waitlist) */}
      <section aria-labelledby="cta-heading" className="py-14 lg:py-20">
        <div className="df-container">
          <Card className="border-[#42606A] bg-[#112A32] p-6 sm:p-10">
            <div className="flex flex-col justify-between gap-6 min-[900px]:flex-row min-[900px]:items-center">
              <div className="space-y-3">
                <Badge variant="mint">No card required</Badge>
                <h2 id="cta-heading" className="df-h2 text-[#F3F9F7]">
                  Ready to plan a server or shape UK launch capacity?
                </h2>
                <p className="df-measure text-base text-[#BDD1D6]">
                  Try the interactive simulation planner now, or complete the dedicated early-access
                  waitlist form to prioritise London, Manchester, and European hardware.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/auth?mode=register"
                  className={buttonVariants({ variant: 'primary', size: 'lg' })}
                >
                  Get started free
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/waitlist"
                  className={buttonVariants({ variant: 'secondary', size: 'lg' })}
                >
                  Join waitlist
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
