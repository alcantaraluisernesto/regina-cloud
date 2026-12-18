import { Badge } from '@regina/ui';
import { useSearchParams } from 'react-router-dom';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { useDocumentMeta } from '../lib/seo';

export function WaitlistPage() {
  const [params] = useSearchParams();
  const product = params.get('product') || 'cloud-vps';
  const plan = params.get('plan') || '';
  const region = params.get('region') || 'London';
  const configId = params.get('config') || '';

  useDocumentMeta(
    'Join Early Access · Regina Cloud Waitlist',
    'Register early-access interest in proposed UK & European cloud plans in GBP. No payment or binding reservation required.',
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="mb-8 text-center">
        <Badge variant="cyan">Early Access · No Payment Required</Badge>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC] sm:text-4xl">
          Register your interest in Regina Cloud
        </h1>
        <p className="mt-2 text-base text-[#CBD5E1]">
          Tell us which services, proposed GBP plans, and regions your team needs. Submitting does
          not create a payment obligation or binding reservation.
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
