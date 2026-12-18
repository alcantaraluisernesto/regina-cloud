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
import { getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

export function ProductsPage() {
  const { products } = useCatalogue();
  const meta = getRouteMeta('/products');

  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/products',
  });

  return (
    <div className="df-container py-12 lg:py-16">
      <div className="space-y-4">
        <Badge variant="mint">Simulation &amp; Proposed Catalogue · GBP</Badge>
        <h1 className="df-display text-[#F3F9F7]">
          Cloud services for UK &amp; European teams
        </h1>
        <p className="df-measure text-base leading-relaxed text-[#BDD1D6] sm:text-lg">
          Cloud VPS is interactive in V2 Simulation mode today. Dedicated Servers, GPU Cloud,
          Android Build Cloud, and Private Cloud are proposed pre-launch offerings collecting early
          demand signals in GBP.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 min-[600px]:grid-cols-2">
        {products.map((product) => {
          const isV2Simulated = product.slug === 'cloud-vps';
          return (
            <Card key={product.id} className="flex flex-col justify-between">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={isV2Simulated ? 'mint' : 'warn'}>
                    {isV2Simulated ? 'V2 Simulation Active' : 'V1 Proposed'}
                  </Badge>
                  <Badge variant="neutral">{product.target_audience}</Badge>
                </div>
                <CardTitle className="mt-2 text-2xl">{product.name}</CardTitle>
                <CardDescription>{product.description}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-[12px] border border-[#335058] bg-[#07191F] px-4 py-3">
                  <div className="df-tag text-[#BDD1D6]">
                    {isV2Simulated ? 'V2 Simulation starting rate' : 'Proposed experimental rate'}
                  </div>
                  <div className="df-tabular mt-1 text-2xl font-bold text-[#80F1CC]">
                    {product.price_display}
                  </div>
                </div>

                <ul className="space-y-2.5 text-sm text-[#BDD1D6]">
                  {product.features.slice(0, 3).map((feat) => (
                    <li key={feat.title} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#80F1CC]"
                        aria-hidden="true"
                      />
                      <span>
                        <strong className="text-[#F3F9F7]">{feat.title}:</strong> {feat.description}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>

              <CardFooter className="flex flex-wrap gap-3 border-t border-[#335058] pt-4">
                <Link
                  to={`/products/${product.slug}`}
                  className={buttonVariants({ variant: 'primary', size: 'md' })}
                >
                  View {product.name}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to={
                    isV2Simulated
                      ? '/dashboard'
                      : `/waitlist?product=${encodeURIComponent(product.slug)}`
                  }
                  className={buttonVariants({ variant: 'secondary', size: 'md' })}
                >
                  {isV2Simulated ? 'Plan a server' : 'Register interest'}
                </Link>
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
