import { Badge } from '@regina/ui';
import { useSearchParams } from 'react-router-dom';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

export function WaitlistPage() {
  const [params] = useSearchParams();
  const product = params.get('product') || 'cloud-vps';
  const plan = params.get('plan') || '';
  const region = params.get('region') || 'London';
  const configId = params.get('config') || '';

  const meta = getRouteMeta('/waitlist');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/waitlist',
  });

  return (
    <div className="df-container max-w-3xl py-12 lg:py-16">
      <div className="mb-8 space-y-3">
        <Badge variant="mint">Early Access · No Payment Required</Badge>
        <h1 className="df-h2 text-[#F3F9F7]">Register your interest in {BRAND_NAME}</h1>
        <p className="df-measure text-base text-[#BDD1D6]">
          Tell us which services, proposed GBP plans, and regions your team needs. Submitting does
          not create a workspace account, payment obligation, or binding reservation.
        </p>
      </div>

      <WaitlistWizard
        defaultProductSlug={product}
        defaultPlanSlug={plan}
        defaultRegion={region}
        configurationId={configId}
        sourcePage="/waitlist"
      />
    </div>
  );
}
