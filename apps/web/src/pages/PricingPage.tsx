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
import { ArrowRight, Check } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ResourceConfigurator } from '../components/ResourceConfigurator';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { useDocumentMeta } from '../lib/seo';

export function PricingPage() {
  const { products, plans } = useCatalogue();

  useDocumentMeta(
    'Pricing · Proposed GBP Plans & Configurator | Regina Cloud',
    'Compare proposed Cloud VPS plans from £9.99/month, Dedicated Servers, GPU Cloud from £0.59/hour, Android Build Cloud, and Private Cloud in GBP.',
  );

  React.useEffect(() => {
    trackEvent('pricing_view', { path: '/pricing' });
  }, []);

  const vpsPlans = plans.filter((p) => p.product_slug === 'cloud-vps');

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="max-w-3xl">
        <Badge variant="cyan">Proposed Pricing · GBP (£)</Badge>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
          Predictable proposed pricing in pounds sterling
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-[#CBD5E1]">
          All rates below are experimental pre-launch proposals designed to validate demand before
          hardware procurement. No payment, card details, or binding reservations are collected.
        </p>
      </div>

      {/* Cloud VPS Tiers */}
      <section className="mt-12">
        <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Proposed Cloud VPS Plans</h2>
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-5">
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
                  <CardTitle>{plan.name}</CardTitle>
                  {plan.is_highlighted && <Badge variant="indigo">Popular</Badge>}
                </div>
                <div className="mt-3">
                  {plan.is_custom ? (
                    <span className="text-2xl font-bold text-[#F8FAFC]">Contact us</span>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-bold text-[#F8FAFC]">
                        £{plan.monthly_price_gbp?.toFixed(2)}
                      </span>
                      <span className="text-xs text-[#94A3B8]">/month</span>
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
                  {plan.is_custom ? 'Request Enterprise' : `Choose ${plan.name}`}
                </Link>
              </CardFooter>
            </Card>
          ))}
        </div>
      </section>

      {/* Cross-service summary table */}
      <section className="mt-16">
        <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          All proposed services at a glance
        </h2>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Note: Hourly GPU pricing is shown separately from monthly plans and is never rolled into
          monthly totals without an explicit usage hours estimate.
        </p>

        <div className="mt-6 overflow-x-auto rounded-xl border border-[#243049] bg-[#111827]">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#243049] bg-[#0B1220] text-xs uppercase tracking-wider text-[#22D3EE]">
                <th className="px-5 py-3.5 font-semibold">Service</th>
                <th className="px-5 py-3.5 font-semibold">Proposed Experimental Price</th>
                <th className="px-5 py-3.5 font-semibold">Primary Audience</th>
                <th className="px-5 py-3.5 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E293B] text-[#E2E8F0]">
              {products.map((prod) => (
                <tr key={prod.id} className="hover:bg-[#162035]/60">
                  <td className="px-5 py-4 font-semibold text-[#F8FAFC]">{prod.name}</td>
                  <td className="px-5 py-4 font-mono text-[#22D3EE]">{prod.price_display}</td>
                  <td className="px-5 py-4 text-[#CBD5E1]">{prod.target_audience}</td>
                  <td className="px-5 py-4">
                    <Link
                      to={`/products/${prod.slug}`}
                      className="inline-flex items-center gap-1 font-semibold text-[#C7D2FE] hover:text-[#22D3EE]"
                    >
                      Details
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Interactive Configurator */}
      <section id="configurator" className="mt-16">
        <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Interactive Resource Configurator
        </h2>
        <p className="mb-6 mt-1 text-sm text-[#CBD5E1]">
          Build a custom specification and save it directly to your early-access registration.
        </p>
        <ResourceConfigurator />
      </section>
    </div>
  );
}
