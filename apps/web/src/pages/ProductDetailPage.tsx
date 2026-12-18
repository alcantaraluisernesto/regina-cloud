import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  PricingCard,
  SkeletonBlock,
  buttonVariants,
  cn,
} from '@regina/ui';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, RefreshCw } from 'lucide-react';
import * as React from 'react';
import { Link, useParams } from 'react-router-dom';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useV2Catalog } from '../lib/catalog-adapter';
import { useDocumentMeta } from '../lib/seo';
import { NotFoundPage } from './NotFoundPage';

export function ProductDetailPage({ forcedSlug }: { forcedSlug?: string }) {
  const params = useParams();
  const slug = forcedSlug || params.slug || '';
  const { products, plans } = useCatalogue();

  const product = products.find((p) => p.slug === slug);
  const productPlans = plans.filter((p) => p.product_slug === slug);
  const isCloudVps = slug === 'cloud-vps';
  const v2Catalog = useV2Catalog();

  const meta = getRouteMeta(`/products/${slug}`);

  useDocumentMeta({
    title: product ? meta.title : `Page Not Found | ${BRAND_NAME}`,
    description: product ? product.description : meta.description,
    canonicalPath: product ? `/products/${product.slug}` : undefined,
    noindex: !product,
  });

  React.useEffect(() => {
    if (product) {
      trackEvent('product_view', {
        product_slug: product.slug,
        path: `/products/${product.slug}`,
      });
    }
  }, [product?.slug]);

  if (!product) {
    return <NotFoundPage />;
  }

  return (
    <div className="df-container py-12 lg:py-16">
      <Link
        to="/products"
        className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-[#BDD1D6] hover:text-[#80F1CC]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to all products
      </Link>

      {/* Hero */}
      <div className="mt-4 grid grid-cols-1 gap-8 min-[900px]:grid-cols-12">
        <div className="space-y-4 min-[900px]:col-span-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={isCloudVps ? 'mint' : 'warn'}>
              {isCloudVps ? 'V2 Simulation Active' : 'V1 Proposed Pre-Launch Offer'}
            </Badge>
            <Badge variant="neutral">{product.target_audience}</Badge>
          </div>
          <h1 className="df-display text-[#F3F9F7]">{product.name}</h1>
          <p className="df-measure text-base leading-relaxed text-[#BDD1D6] sm:text-lg">
            {product.description}
          </p>
        </div>

        <Card className="bg-[#0B2027] min-[900px]:col-span-4">
          <CardHeader>
            <div className="df-tag text-[#80F1CC]">
              {isCloudVps ? 'V2 Simulation Starting Rate' : 'Proposed Starting Rate'}
            </div>
            <div className="df-tabular mt-1 text-3xl font-bold text-[#F3F9F7]">
              {product.price_display}
            </div>
            <CardDescription className="mt-1">
              {isCloudVps
                ? 'Active in Simulation mode with immutable GBP quotes. No card required.'
                : 'Proposed GBP tariff for early-access validation. No payment or binding reservation.'}
            </CardDescription>
          </CardHeader>
          <CardFooter className="flex flex-col gap-2">
            {isCloudVps ? (
              <Link
                to="/dashboard"
                className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full')}
              >
                Plan a server now
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : (
              <a
                href="#register-interest"
                className={cn(buttonVariants({ variant: 'primary', size: 'md' }), 'w-full')}
              >
                Register interest in {product.name}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            )}
          </CardFooter>
        </Card>
      </div>

      {/* Live V2 Cloud VPS Plans (40/80/160/320 GB SSD) */}
      {isCloudVps && (
        <section className="mt-14 border-t border-[#335058] pt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="df-tag text-[#80F1CC]">Live V2 Catalogue (GBP)</p>
              <h2 className="df-h2 mt-2 text-[#F3F9F7]">Cloud VPS Specifications</h2>
            </div>
            <Link
              to="/pricing"
              className="inline-flex min-h-12 items-center text-sm font-semibold text-[#80F1CC] hover:underline"
            >
              Open full pricing &amp; calculator →
            </Link>
          </div>

          {v2Catalog.status === 'loading' && (
            <div className="mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <Card key={i} className="space-y-4 p-6">
                  <SkeletonBlock className="h-6 w-28" />
                  <SkeletonBlock className="h-14 w-full" />
                  <SkeletonBlock className="h-24 w-full" />
                </Card>
              ))}
            </div>
          )}

          {v2Catalog.status === 'error' && (
            <Alert variant="error" className="mt-6 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <span>{v2Catalog.error}</span>
              </div>
              <Button type="button" variant="secondary" onClick={v2Catalog.retry}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Retry catalogue
              </Button>
            </Alert>
          )}

          {v2Catalog.status === 'ready' && (
            <div className="mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4">
              {v2Catalog.plans.map((plan) => (
                <PricingCard
                  key={plan.id}
                  name={plan.name}
                  tagline={`${plan.primaryLocationLabel} · ${plan.hetznerServerType.toUpperCase()}`}
                  badge={plan.recommended ? 'Popular' : 'Simulation'}
                  badgeVariant={plan.recommended ? 'mint' : 'neutral'}
                  highlighted={plan.recommended}
                  priceLabel={plan.monthlyPriceLabel}
                  priceSuffix="/ month"
                  totalNote={`With managed stack: ${plan.totalWithManagedLabel}/mo`}
                  summaryRows={[
                    { label: 'Compute', value: `${plan.vcpu} vCPU · ${plan.ramGb} GB` },
                    { label: 'Storage', value: `${plan.diskGb} GB SSD` },
                    { label: 'Backups', value: `+${plan.backupLabel}/mo` },
                  ]}
                  action={
                    <Link
                      to={`/dashboard?plan=${encodeURIComponent(plan.slug)}`}
                      className={cn(
                        buttonVariants({
                          variant: plan.recommended ? 'primary' : 'secondary',
                          size: 'md',
                        }),
                        'w-full',
                      )}
                    >
                      Plan {plan.name}
                    </Link>
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Non-VPS V1 Proposed Plans */}
      {!isCloudVps && productPlans.length > 0 && (
        <section className="mt-14 border-t border-[#335058] pt-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="df-tag text-[#FFCD88]">V1 Proposed Plans</p>
              <h2 className="df-h2 mt-2 text-[#F3F9F7]">Proposed {product.name} tiers</h2>
            </div>
            <Link
              to="/pricing"
              className="inline-flex min-h-12 items-center text-sm font-semibold text-[#80F1CC] hover:underline"
            >
              Compare all GBP plans →
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3">
            {productPlans.map((plan) => (
              <Card key={plan.id} className="flex flex-col justify-between">
                <CardHeader>
                  <CardTitle>{plan.name}</CardTitle>
                  <div className="df-tabular mt-2 text-2xl font-bold text-[#80F1CC]">
                    {plan.price_label}
                  </div>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2 text-sm text-[#BDD1D6]">
                    {plan.specs.map((spec) => (
                      <li key={spec} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#80F1CC]" aria-hidden="true" />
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
                    className={cn(buttonVariants({ variant: 'secondary', size: 'md' }), 'w-full')}
                  >
                    Register interest in {plan.name}
                  </Link>
                </CardFooter>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Capabilities */}
      <section className="mt-14 border-t border-[#335058] pt-12">
        <h2 className="df-h2 text-[#F3F9F7]">Proposed capabilities &amp; architecture</h2>
        <div className="mt-6 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2">
          {product.features.map((feat) => (
            <Card key={feat.title}>
              <CardHeader>
                <CardTitle>{feat.title}</CardTitle>
                <CardDescription>{feat.description}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      </section>

      {/* Use cases */}
      <section className="mt-14 border-t border-[#335058] pt-12">
        <h2 className="df-h2 text-[#F3F9F7]">Typical workloads</h2>
        <div className="mt-6 grid grid-cols-1 gap-4 min-[900px]:grid-cols-3">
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

      {/* Waitlist */}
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
