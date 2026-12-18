import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  buttonVariants,
} from '@regina/ui';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import * as React from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { useDocumentMeta } from '../lib/seo';

export function ProductDetailPage({ forcedSlug }: { forcedSlug?: string }) {
  const params = useParams();
  const slug = forcedSlug || params.slug || '';
  const { products, plans } = useCatalogue();

  const product = products.find((p) => p.slug === slug);
  const productPlans = plans.filter((p) => p.product_slug === slug);

  useDocumentMeta(
    product ? `${product.name} · Regina Cloud (Proposed)` : 'Product · Regina Cloud',
    product?.description || 'Proposed UK & European cloud infrastructure by Regina Cloud.',
  );

  React.useEffect(() => {
    if (product) {
      trackEvent('product_view', {
        product_slug: product.slug,
        path: `/products/${product.slug}`,
      });
    }
  }, [product?.slug]);

  if (!product) {
    return <Navigate to="/products" replace />;
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <Link
        to="/products"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#94A3B8] hover:text-[#22D3EE]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to all products
      </Link>

      {/* Hero */}
      <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="cyan">Proposed Pre-Launch Offer</Badge>
            <Badge variant="neutral">{product.target_audience}</Badge>
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
            {product.name}
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-[#CBD5E1]">{product.description}</p>
        </div>

        <Card className="border-[#364466] bg-[#0D1526] lg:col-span-4">
          <CardHeader>
            <div className="text-xs font-semibold uppercase tracking-wider text-[#22D3EE]">
              Experimental Starting Rate
            </div>
            <div className="mt-1 text-3xl font-bold text-[#F8FAFC]">{product.price_display}</div>
            <CardDescription className="mt-1">
              Proposed GBP tariff for commercial validation. No payment or binding reservation.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <a
              href="#register-interest"
              className={`${buttonVariants({ variant: 'primary', size: 'md' })} w-full`}
            >
              Register interest in {product.name}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </CardFooter>
        </Card>
      </div>

      {/* Features */}
      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
          Proposed capabilities &amp; architecture
        </h2>
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {product.features.map((feat) => (
            <Card key={feat.title}>
              <CardHeader>
                <CardTitle className="text-lg text-[#F8FAFC]">{feat.title}</CardTitle>
                <CardDescription>{feat.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {/* Plans */}
      {productPlans.length > 0 && (
        <section className="mt-14">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">
                Proposed {product.name} plans
              </h2>
              <p className="mt-1 text-sm text-[#94A3B8]">
                All prices in GBP are proposed pre-launch plans subject to validated demand.
              </p>
            </div>
            <Link
              to="/pricing"
              className="text-sm font-semibold text-[#22D3EE] hover:underline"
            >
              Open interactive GBP configurator →
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3 lg:grid-cols-5">
            {productPlans.map((plan) => (
              <Card key={plan.id} className="flex flex-col justify-between">
                <CardHeader>
                  <CardTitle>{plan.name}</CardTitle>
                  <div className="mt-2 text-2xl font-bold text-[#22D3EE]">{plan.price_label}</div>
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
                    to={`/waitlist?product=${encodeURIComponent(product.slug)}&plan=${encodeURIComponent(plan.slug)}`}
                    onClick={() =>
                      trackEvent('plan_selected', {
                        product_slug: product.slug,
                        plan_slug: plan.slug,
                      })
                    }
                    className={`${buttonVariants({ variant: 'secondary', size: 'sm' })} w-full`}
                  >
                    Choose {plan.name}
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Use cases */}
      <section className="mt-14">
        <h2 className="text-2xl font-bold tracking-tight text-[#F8FAFC]">Typical workloads</h2>
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-3">
          {product.use_cases.map((uc) => (
            <Card key={uc.title}>
              <CardHeader>
                <CardTitle className="text-base">{uc.title}</CardTitle>
                <CardDescription>{uc.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {/* Embedded waitlist */}
      <section id="register-interest" className="mx-auto mt-16 max-w-3xl">
        <WaitlistWizard
          defaultProductSlug={product.slug}
          sourcePage={`/products/${product.slug}`}
          compactHeading={`Register early-access interest in ${product.name}`}
        />
      </section>
    </div>
  );
}
