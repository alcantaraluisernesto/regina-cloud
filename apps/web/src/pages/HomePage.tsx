import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  buttonVariants,
  cn,
} from '@regina/ui';
import {
  ArrowRight,
  Check,
  Cpu,
  Globe2,
  HardDrive,
  HelpCircle,
  Layers,
  Server,
  Shield,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { HeroRackVisual } from '../components/HeroRackVisual';
import { ResourceConfigurator } from '../components/ResourceConfigurator';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { useDocumentMeta } from '../lib/seo';

const PRODUCT_ICONS: Record<string, typeof Server> = {
  'cloud-vps': Server,
  'dedicated-servers': HardDrive,
  'gpu-cloud': Cpu,
  'android-build-cloud': Smartphone,
  'private-cloud': Shield,
};

const USE_CASES = [
  {
    title: 'UK & European SaaS backends',
    description:
      'Host APIs, worker queues, and PostgreSQL databases with predictable monthly GBP billing instead of complex egress fees.',
    tag: 'Cloud VPS · Dedicated',
  },
  {
    title: 'AI inference & fine-tuning pipelines',
    description:
      'Run open-weight inference or periodic adapter training on proposed hourly GPU instances with European data residency.',
    tag: 'GPU Cloud',
  },
  {
    title: 'Faster Android Gradle CI/CD',
    description:
      'Move heavy multi-module Kotlin and Compose builds onto dedicated remote runners with a shared build cache.',
    tag: 'Android Build Cloud',
  },
  {
    title: 'Isolated SME environments',
    description:
      'Consolidate internal business apps, staging stacks, and client portals into private-networked compute pools.',
    tag: 'Private Cloud',
  },
];

const FAQS = [
  {
    q: 'Are these servers available to provision today?',
    a: 'Not yet. Regina Cloud is currently in its early-access validation phase. We are measuring real demand for products, regions, and GBP pricing tiers before committing to hardware procurement.',
  },
  {
    q: 'Do I need to enter a payment card or make a binding commitment?',
    a: 'No. Joining the early-access list or saving a resource configuration is completely free and non-binding. We collect zero payments on this website.',
  },
  {
    q: 'Where is the infrastructure hosted right now, and will London be available?',
    a: 'This early-access pilot website runs on infrastructure in Nuremberg, Germany. London and Manchester (UK), along with Frankfurt and Amsterdam, are proposed launch regions whose rollout order depends on early-access demand.',
  },
  {
    q: 'Are the GBP prices final?',
    a: 'All prices shown—including Cloud VPS from £9.99/month and GPU Cloud from £0.59/hour—are proposed experimental prices used to validate market fit. Final launch tariffs will be confirmed prior to any paid onboarding.',
  },
  {
    q: 'How is my email address used and protected?',
    a: 'Your contact details are stored securely server-side with UK GDPR consent metadata (timestamp, purpose, and Privacy Notice version). We never sell your details, never place personal data in analytics events, and keep optional marketing consent strictly separate.',
  },
];

export function HomePage() {
  const { products, plans, experiment } = useCatalogue();

  useDocumentMeta(
    'Regina Cloud · Cloud Infrastructure Built for Developers (Early Access)',
    'Proposed UK & European Cloud VPS, Dedicated Servers, GPU Cloud, Android Build Cloud, and Private Cloud plans in GBP from £9.99/month. No payment required.',
  );

  const vpsPlans = plans.filter((p) => p.product_slug === 'cloud-vps');
  const heroPreviewPlans = vpsPlans.filter((p) =>
    ['starter', 'developer', 'professional'].includes(p.slug),
  );

  const heroHeadline =
    experiment?.payload.hero_headline || 'Cloud infrastructure built for developers.';
  const primaryCta = experiment?.payload.hero_primary_cta || 'Join Early Access';
  const secondaryCta = experiment?.payload.hero_secondary_cta || 'Explore Pricing';

  return (
    <div>
      {/* 1. HERO PRESENTATION */}
      <section className="relative overflow-hidden border-b border-[#1E293B] bg-[radial-gradient(ellipse_at_top_right,rgba(99,102,241,0.16),transparent_55%),radial-gradient(ellipse_at_bottom_left,rgba(34,211,238,0.08),transparent_50%)]">
        <div className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#22D3EE]">
                <span>EARLY ACCESS</span>
                <span aria-hidden="true">/</span>
                <span>UK &amp; EUROPE</span>
              </div>

              <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl lg:text-6xl lg:leading-[1.06]">
                {heroHeadline}
              </h1>

              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-[#CBD5E1]">
                Flexible compute, dedicated servers and GPU infrastructure for your next project.
                Starting from <strong className="font-semibold text-[#F8FAFC]">£9.99/month</strong>.
                Proposed plans in GBP—no payment or reservation required.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <Link
                  to="/waitlist"
                  className={buttonVariants({ variant: 'primary', size: 'lg' })}
                >
                  {primaryCta}
                </Link>
                <Link
                  to="/pricing"
                  className={buttonVariants({ variant: 'secondary', size: 'lg' })}
                >
                  {secondaryCta}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-5">
              <HeroRackVisual />
            </div>
          </div>

          {/* 3-plan preview strip matching Figure 01 (stacks on mobile) */}
          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
            {heroPreviewPlans.map((plan) => (
              <Link
                key={plan.id}
                to={`/waitlist?product=cloud-vps&plan=${encodeURIComponent(plan.slug)}`}
                onClick={() =>
                  trackEvent('plan_selected', {
                    product_slug: 'cloud-vps',
                    plan_slug: plan.slug,
                  })
                }
                className="group rounded-xl border border-[#364466] bg-[#111827] p-6 transition-colors motion-reduce:transition-none hover:border-[#22D3EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-semibold text-[#22D3EE]">{plan.name}</span>
                  <span className="text-xs font-medium text-[#94A3B8]">Proposed</span>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-bold tracking-tight text-[#F8FAFC]">
                    £{plan.monthly_price_gbp?.toFixed(2)}
                  </span>
                  <span className="text-sm text-[#94A3B8]">/ month</span>
                </div>
                <p className="mt-2 text-sm text-[#CBD5E1]">
                  {plan.vcpu} vCPU · {plan.ram_gb} GB RAM · {plan.storage_gb} GB SSD
                </p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 2. PRODUCTS */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <Badge variant="cyan">Proposed Services</Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Five focused infrastructure products
            </h2>
            <p className="mt-2 max-w-2xl text-base text-[#CBD5E1]">
              Every product below is a proposed pre-launch offering. Explore specifications and
              register your interest to shape our launch roadmap.
            </p>
          </div>
          <Link
            to="/products"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#22D3EE] hover:text-[#67E8F9]"
          >
            View all products
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {products.map((product) => {
            const Icon = PRODUCT_ICONS[product.slug] || Layers;
            return (
              <Card
                key={product.id}
                className="flex flex-col justify-between transition-colors motion-reduce:transition-none hover:border-[#6366F1]"
              >
                <CardHeader>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#33415E] bg-[#0B1220] text-[#22D3EE]">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <Badge variant="neutral">{product.target_audience}</Badge>
                  </div>
                  <CardTitle className="mt-4 text-xl">{product.name}</CardTitle>
                  <CardDescription>{product.tagline}</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="text-xs font-medium uppercase tracking-wider text-[#94A3B8]">
                    Experimental pricing
                  </div>
                  <div className="mt-1 text-2xl font-bold text-[#F8FAFC]">
                    {product.price_display}
                  </div>
                </CardContent>
                <CardFooter className="justify-between border-t border-[#1E293B] pt-4">
                  <Link
                    to={`/products/${product.slug}`}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#22D3EE] hover:text-[#67E8F9]"
                  >
                    Explore {product.name}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      </section>

      {/* 3. INTERACTIVE CONFIGURATOR */}
      <section
        id="configurator"
        className="border-y border-[#1E293B] bg-[#0A101C] py-16 lg:py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-10 max-w-2xl">
            <Badge variant="indigo">Interactive Configurator</Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Estimate your ideal specification in GBP
            </h2>
            <p className="mt-2 text-base text-[#CBD5E1]">
              Configure the exact CPU, RAM, NVMe storage, GPU, region, OS, and backup options your
              team needs. Pricing rates are managed centrally and recalculated on the server when
              saved.
            </p>
          </div>
          <ResourceConfigurator />
        </div>
      </section>

      {/* 4. PRICING */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <Badge variant="cyan">Proposed Cloud VPS Tiers</Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Simple, proposed monthly pricing in GBP
            </h2>
            <p className="mt-2 max-w-2xl text-base text-[#CBD5E1]">
              No hidden currency conversion fees. All tiers below are proposed pre-launch plans to
              validate market demand—no payment required.
            </p>
          </div>
          <Link
            to="/pricing"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#22D3EE] hover:text-[#67E8F9]"
          >
            Full pricing comparison
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
          {vpsPlans.map((plan) => (
            <Card
              key={plan.id}
              className={cn(
                'flex flex-col justify-between',
                plan.is_highlighted && 'border-[#6366F1] ring-1 ring-[#6366F1]/40',
              )}
            >
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-lg">{plan.name}</CardTitle>
                  {plan.is_highlighted && <Badge variant="indigo">Popular tier</Badge>}
                </div>
                <div className="mt-3">
                  {plan.is_custom ? (
                    <span className="text-2xl font-bold text-[#F8FAFC]">Contact us</span>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-[#F8FAFC]">
                        £{plan.monthly_price_gbp?.toFixed(2)}
                      </span>
                      <span className="text-xs text-[#94A3B8]">/mo</span>
                    </div>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-sm text-[#CBD5E1]">
                  {plan.specs.map((spec) => (
                    <li key={spec} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
              <CardFooter>
                <Link
                  to={`/waitlist?product=cloud-vps&plan=${encodeURIComponent(plan.slug)}`}
                  onClick={() =>
                    trackEvent('plan_selected', {
                      product_slug: 'cloud-vps',
                      plan_slug: plan.slug,
                    })
                  }
                  className={cn(
                    buttonVariants({
                      variant: plan.is_highlighted ? 'primary' : 'secondary',
                      size: 'sm',
                    }),
                    'w-full',
                  )}
                >
                  {plan.is_custom ? 'Discuss requirements' : `Select ${plan.name}`}
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>

      {/* 5. USE CASES */}
      <section className="border-t border-[#1E293B] bg-[#0A101C] py-16 lg:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <Badge variant="neutral">Target Workloads</Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Built around real developer workflows
            </h2>
            <p className="mt-2 text-base text-[#CBD5E1]">
              Designed for teams who want straightforward Linux compute, transparent GBP invoices,
              and direct engineering feedback during early access.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {USE_CASES.map((uc) => (
              <Card key={uc.title}>
                <CardHeader>
                  <Badge variant="cyan" className="w-fit">
                    {uc.tag}
                  </Badge>
                  <CardTitle className="mt-3 text-xl">{uc.title}</CardTitle>
                  <CardDescription>{uc.description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* 6. PLANNED INFRASTRUCTURE */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <Badge variant="success">
              <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
              Infrastructure Transparency
            </Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Honest roadmap for UK &amp; European regions
            </h2>
            <p className="mt-3 text-base leading-relaxed text-[#CBD5E1]">
              We believe trust starts before day one. We do not own private datacentres today, and
              we do not publish fabricated uptime SLAs ahead of launch.
            </p>
            <p className="mt-3 text-base leading-relaxed text-[#CBD5E1]">
              Our current early-access validation website runs on European infrastructure in{' '}
              <strong className="text-[#F8FAFC]">Nuremberg, Germany</strong>. Proposed launch
              regions—starting with <strong className="text-[#F8FAFC]">London (UK)</strong>,
              Manchester, Frankfurt, and Amsterdam—will be prioritised strictly by verified demand.
            </p>
            <div className="mt-6">
              <Link
                to="/infrastructure"
                className={buttonVariants({ variant: 'secondary', size: 'md' })}
              >
                Read infrastructure details
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            <Card>
              <CardHeader>
                <Badge variant="success" className="w-fit">Active Pilot Host</Badge>
                <CardTitle className="mt-2">Nuremberg, Germany</CardTitle>
                <CardDescription>
                  Hosts this early-access validation site, API, and encrypted HTTPS delivery today.
                </CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <Badge variant="cyan" className="w-fit">Proposed Region</Badge>
                <CardTitle className="mt-2">London, United Kingdom</CardTitle>
                <CardDescription>
                  Primary proposed UK location for low-latency domestic traffic and UK data residency.
                </CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <Badge variant="neutral" className="w-fit">Proposed Region</Badge>
                <CardTitle className="mt-2">Frankfurt &amp; Amsterdam</CardTitle>
                <CardDescription>
                  Proposed mainland European hubs for EU workloads and cross-region resilience.
                </CardDescription>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader>
                <Badge variant="indigo" className="w-fit">Proposed Region</Badge>
                <CardTitle className="mt-2">Manchester, United Kingdom</CardTitle>
                <CardDescription>
                  Secondary proposed UK regional site evaluated for northern UK teams and redundancy.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </section>

      {/* 7. FAQ */}
      <section className="border-t border-[#1E293B] bg-[#0A101C] py-16 lg:py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <Badge variant="neutral">
              <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
              Frequently Asked Questions
            </Badge>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
              Clear answers about early access
            </h2>
          </div>

          <div className="mt-10 space-y-3">
            {FAQS.map((item) => (
              <details
                key={item.q}
                className="group rounded-xl border border-[#243049] bg-[#111827] px-5 py-4 open:border-[#6366F1]"
              >
                <summary className="cursor-pointer list-none text-base font-semibold text-[#F8FAFC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22D3EE]">
                  <span className="flex items-center justify-between gap-4">
                    <span>{item.q}</span>
                    <span
                      className="text-xl text-[#22D3EE] transition-transform group-open:rotate-45 motion-reduce:transition-none"
                      aria-hidden="true"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1]">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 8. EARLY-ACCESS REGISTRATION */}
      <section id="early-access" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="mb-8 text-center">
          <Badge variant="cyan">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Shape Regina Cloud
          </Badge>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
            Register your early-access interest
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-base text-[#CBD5E1]">
            Takes under two minutes. Share which services, regions, and GBP tiers matter most to
            your team.
          </p>
        </div>
        <WaitlistWizard sourcePage="/" />
      </section>
    </div>
  );
}
