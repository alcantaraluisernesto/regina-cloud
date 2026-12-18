import { Badge, Card, buttonVariants } from '@regina/ui';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { NOT_FOUND_META } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

export function NotFoundPage() {
  useDocumentMeta({
    title: NOT_FOUND_META.title,
    description: NOT_FOUND_META.description,
    noindex: true,
  });

  return (
    <div className="df-container py-20">
      <Card className="mx-auto max-w-2xl p-8 sm:p-10">
        <Badge variant="warn">404 · Not Found</Badge>
        <h1 className="df-h2 mt-4 text-[#F3F9F7]">We could not find that page</h1>
        <p className="df-measure mt-3 text-base text-[#BDD1D6]">
          The route you requested does not exist or may have moved. Return to the main preview,
          inspect GBP pricing, or launch the simulation server planner.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/" className={buttonVariants({ variant: 'primary', size: 'md' })}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Home
          </Link>
          <Link to="/pricing" className={buttonVariants({ variant: 'secondary', size: 'md' })}>
            Compare GBP Pricing
          </Link>
          <Link to="/dashboard" className={buttonVariants({ variant: 'outline', size: 'md' })}>
            Plan a server
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </Card>
    </div>
  );
}
