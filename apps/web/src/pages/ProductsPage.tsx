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
import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { useDocumentMeta } from '../lib/seo';

export function ProductsPage() {
  const { products } = useCatalogue();

  useDocumentMeta(
    'Products · Regina Cloud (Proposed UK & EU Services)',
    'Explore proposed Cloud VPS, Dedicated Servers, GPU Cloud, Android Build Cloud, and Private Cloud services in GBP.',
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="max-w-3xl">
        <Badge variant="cyan">Proposed Catalogue · GBP</Badge>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
          Cloud products designed for UK &amp; European teams
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-[#CBD5E1]">
          Every product below is a proposed pre-launch offering. Select a service to inspect
          features, proposed GBP pricing, and register your early-access requirements.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
        {products.map((product) => (
          <Card key={product.id} className="flex flex-col justify-between">
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <Badge variant="indigo">{product.category}</Badge>
                <Badge variant="neutral">{product.target_audience}</Badge>
              </div>
              <CardTitle className="mt-3 text-2xl">{product.name}</CardTitle>
              <CardDescription>{product.description}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="rounded-xl border border-[#243049] bg-[#0B1220] px-4 py-3">
                <div className="text-xs uppercase tracking-wider text-[#94A3B8]">
                  Proposed experimental rate
                </div>
                <div className="mt-0.5 text-2xl font-bold text-[#22D3EE]">
                  {product.price_display}
                </div>
              </div>

              <ul className="space-y-2 text-sm text-[#CBD5E1]">
                {product.features.slice(0, 3).map((feat) => (
                  <li key={feat.title} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" aria-hidden="true" />
                    <span>
                      <strong className="text-[#F8FAFC]">{feat.title}:</strong> {feat.description}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>

            <CardFooter className="flex flex-wrap gap-3 border-t border-[#1E293B] pt-4">
              <Link
                to={`/products/${product.slug}`}
                className={buttonVariants({ variant: 'primary', size: 'sm' })}
              >
                View {product.name}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={`/waitlist?product=${encodeURIComponent(product.slug)}`}
                className={buttonVariants({ variant: 'secondary', size: 'sm' })}
              >
                Register interest
              </Link>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
