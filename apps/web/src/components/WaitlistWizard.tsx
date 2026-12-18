import type { PurchaseIntent } from '@regina/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  Textarea,
  cn,
} from '@regina/ui';
import { PURCHASE_INTENTS, PURCHASE_INTENT_LABELS } from '@regina/validation/client';
import { ArrowLeft, ArrowRight, CheckCircle2, Lock } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { useCatalogue } from '../context/CatalogueContext';
import { captureUtmFromUrl, trackEvent } from '../lib/analytics';
import { ApiError, submitWaitlist } from '../lib/api';

const CURRENT_PROVIDERS = [
  'AWS',
  'DigitalOcean',
  'Hetzner',
  'Google Cloud (GCP)',
  'Microsoft Azure',
  'Linode / Akamai',
  'Vultr',
  'OVHcloud',
  'Render / Railway / Fly.io',
  'Self-hosted / On-premises',
  'Other',
];

const REGIONS = ['London', 'Manchester', 'Frankfurt', 'Nuremberg', 'Amsterdam', 'No preference'];

const STEP_LABELS = ['Contact', 'Needs', 'Intent', 'Feedback'] as const;

export interface WaitlistWizardProps {
  defaultProductSlug?: string;
  defaultPlanSlug?: string;
  defaultRegion?: string;
  defaultDesiredResources?: string;
  configurationId?: string;
  sourcePage?: string;
  compactHeading?: string;
}

interface WizardState {
  email: string;
  name: string;
  company: string;
  product_slug: string;
  plan_slug: string;
  current_provider: string;
  monthly_spend_gbp: string;
  preferred_region: string;
  desired_resources: string;
  purchase_intent: PurchaseIntent | '';
  feedback_message: string;
  privacy_consent: boolean;
  marketing_consent: boolean;
  website_url: string;
}

export function WaitlistWizard({
  defaultProductSlug = 'cloud-vps',
  defaultPlanSlug = '',
  defaultRegion = 'London',
  defaultDesiredResources = '',
  configurationId = '',
  sourcePage,
  compactHeading,
}: WaitlistWizardProps) {
  const { products, plans, privacyNoticeVersion, experiment, lastSavedConfiguration } =
    useCatalogue();

  const resolvedConfigId = configurationId || lastSavedConfiguration?.id || '';

  const [step, setStep] = React.useState<number>(0);
  const [startedTracked, setStartedTracked] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [errorBanner, setErrorBanner] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [confirmation, setConfirmation] = React.useState<{
    deduplicated: boolean;
    message: string;
    lead_id: string;
  } | null>(null);

  const [form, setForm] = React.useState<WizardState>(() => ({
    email: '',
    name: '',
    company: '',
    product_slug: defaultProductSlug,
    plan_slug: defaultPlanSlug,
    current_provider: '',
    monthly_spend_gbp: '',
    preferred_region: defaultRegion,
    desired_resources:
      defaultDesiredResources ||
      (lastSavedConfiguration
        ? `${lastSavedConfiguration.cpu} vCPU, ${lastSavedConfiguration.ram} GB RAM, ${lastSavedConfiguration.storage} GB SSD (${lastSavedConfiguration.region}, ${lastSavedConfiguration.os}${lastSavedConfiguration.backup ? ', Backups' : ''})`
        : ''),
    purchase_intent: '',
    feedback_message: '',
    privacy_consent: false,
    marketing_consent: false,
    website_url: '',
  }));

  React.useEffect(() => {
    if (defaultProductSlug) {
      setForm((prev) => ({
        ...prev,
        product_slug: prev.product_slug || defaultProductSlug,
      }));
    }
  }, [defaultProductSlug]);

  React.useEffect(() => {
    if (defaultDesiredResources) {
      setForm((prev) => ({
        ...prev,
        desired_resources: defaultDesiredResources,
      }));
    }
  }, [defaultDesiredResources]);

  const markStarted = () => {
    if (!startedTracked) {
      setStartedTracked(true);
      trackEvent('waitlist_started', {
        product_slug: form.product_slug || null,
        plan_slug: form.plan_slug || null,
        experiment_key: experiment?.experiment_key ?? null,
        experiment_variant: experiment?.variant_key ?? null,
      });
    }
  };

  const updateField = <K extends keyof WizardState>(key: K, value: WizardState[K]) => {
    markStarted();
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const filteredPlans = React.useMemo(
    () =>
      form.product_slug
        ? plans.filter((p) => p.product_slug === form.product_slug)
        : plans,
    [plans, form.product_slug],
  );

  const validateStep = (currentStep: number): boolean => {
    const errors: Record<string, string> = {};
    if (currentStep === 0) {
      const trimmedEmail = form.email.trim();
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        errors.email = 'Please enter a valid email address.';
      }
      if (!form.privacy_consent) {
        errors.privacy_consent =
          'Please confirm that you have read the Privacy Notice so we can record your interest.';
      }
    }
    if (currentStep === 2) {
      if (!form.purchase_intent) {
        errors.purchase_intent = 'Please choose when you would be ready to purchase this service.';
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorBanner('Please check the highlighted field below before continuing.');
      return false;
    }
    setErrorBanner(null);
    return true;
  };

  const handleNext = () => {
    if (!validateStep(step)) return;
    setStep((s) => Math.min(3, s + 1));
  };

  const handleBack = () => {
    setErrorBanner(null);
    setStep((s) => Math.max(0, s - 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step < 3) {
      handleNext();
      return;
    }
    if (!validateStep(0) || !validateStep(2)) {
      if (!form.email.trim() || !form.privacy_consent) setStep(0);
      else if (!form.purchase_intent) setStep(2);
      return;
    }

    setSubmitting(true);
    setErrorBanner(null);
    const utm = captureUtmFromUrl();

    try {
      const response = await submitWaitlist({
        email: form.email.trim(),
        name: form.name.trim(),
        company: form.company.trim(),
        product_slug: form.product_slug,
        plan_slug: form.plan_slug,
        current_provider: form.current_provider,
        monthly_spend_gbp:
          form.monthly_spend_gbp.trim() === '' ? null : Number(form.monthly_spend_gbp),
        preferred_region: form.preferred_region,
        desired_resources: form.desired_resources.trim(),
        purchase_intent: form.purchase_intent as PurchaseIntent,
        feedback_message: form.feedback_message.trim(),
        configuration_id: resolvedConfigId,
        privacy_consent: true,
        privacy_notice_version: privacyNoticeVersion,
        marketing_consent: form.marketing_consent,
        source_page: sourcePage || window.location.pathname,
        utm_source: utm.utm_source || '',
        utm_medium: utm.utm_medium || '',
        utm_campaign: utm.utm_campaign || '',
        experiment_key: experiment?.experiment_key || '',
        experiment_variant: experiment?.variant_key || '',
        website_url: form.website_url,
      });

      // Confirm ONLY after server persistence succeeds
      setConfirmation({
        deduplicated: response.deduplicated,
        message: response.message,
        lead_id: response.lead_id,
      });

      trackEvent('waitlist_completed', {
        product_slug: form.product_slug || null,
        plan_slug: form.plan_slug || null,
        experiment_key: experiment?.experiment_key ?? null,
        experiment_variant: experiment?.variant_key ?? null,
        metadata: {
          purchase_intent: form.purchase_intent,
          deduplicated: response.deduplicated,
          has_configuration: Boolean(resolvedConfigId),
        },
      });

      if (form.feedback_message.trim().length >= 3) {
        trackEvent('feedback_submitted', {
          product_slug: form.product_slug || null,
        });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorBanner(err.message);
        const mapped: Record<string, string> = {};
        for (const issue of err.issues) {
          mapped[issue.field] = issue.message;
        }
        setFieldErrors(mapped);
      } else {
        setErrorBanner('We could not save your registration right now. Please try again shortly.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <Card className="border-[#10B981]/50 bg-[#0D1A18]">
        <CardContent className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#10B981]/15 text-[#10B981]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="mt-4 text-2xl font-bold text-[#F8FAFC]">
            {confirmation.deduplicated ? 'Preferences updated' : 'You are on the early-access list'}
          </h3>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-[#CBD5E1]">
            {confirmation.message}
          </p>
          <p className="mt-4 font-mono text-xs text-[#94A3B8]">
            Reference: {confirmation.lead_id.slice(0, 8)} · Privacy Notice {privacyNoticeVersion}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setConfirmation(null);
                setStep(0);
              }}
            >
              Update my responses
            </Button>
            <Link
              to="/pricing"
              className="inline-flex h-11 items-center rounded-xl border border-[#364466] px-5 text-sm font-semibold text-[#F8FAFC] hover:bg-[#111827]"
            >
              Explore proposed plans
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-[#2B3958]">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="cyan">Step {step + 1} of 4 · {STEP_LABELS[step]}</Badge>
          <span className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8]">
            <Lock className="h-3.5 w-3.5 text-[#10B981]" aria-hidden="true" />
            No payment required
          </span>
        </div>
        <CardTitle className="mt-2 text-2xl">
          {compactHeading || 'Join Regina Cloud Early Access'}
        </CardTitle>
        <CardDescription>
          Help us prioritise UK &amp; European hardware, pricing tiers, and regions before launch.
          All fields are preserved if you step back.
        </CardDescription>

        {/* Accessible step indicator */}
        <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Registration progress">
          {STEP_LABELS.map((label, idx) => {
            const isCurrent = idx === step;
            const isDone = idx < step;
            return (
              <li key={label} className="space-y-1.5">
                <div
                  className={cn(
                    'h-1.5 rounded-full transition-colors motion-reduce:transition-none',
                    isDone
                      ? 'bg-[#10B981]'
                      : isCurrent
                        ? 'bg-[#22D3EE]'
                        : 'bg-[#1E293B]',
                  )}
                />
                <span
                  className={cn(
                    'block text-xs font-medium',
                    isCurrent ? 'text-[#22D3EE]' : isDone ? 'text-[#A7F3D0]' : 'text-[#94A3B8]',
                  )}
                >
                  {idx + 1}. {label}
                </span>
              </li>
            );
          })}
        </ol>
      </CardHeader>

      <CardContent>
        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
          {/* Anti-spam honeypot hidden from humans & screen readers */}
          <div className="hidden" aria-hidden="true">
            <label htmlFor="website_url">Website</label>
            <input
              id="website_url"
              name="website_url"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={form.website_url}
              onChange={(e) => updateField('website_url', e.target.value)}
            />
          </div>

          {errorBanner && <Alert variant="error">{errorBanner}</Alert>}

          {/* STEP 1: Contact */}
          {step === 0 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="wl-email" className="mb-1.5">
                  Work or developer email <span className="text-[#22D3EE]">*</span>
                </Label>
                <Input
                  id="wl-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@company.co.uk"
                  value={form.email}
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? 'wl-email-error' : undefined}
                  onChange={(e) => updateField('email', e.target.value)}
                />
                {fieldErrors.email && (
                  <p id="wl-email-error" role="alert" className="mt-1.5 text-xs text-[#FCA5A5]">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="wl-name" className="mb-1.5">
                    Name <span className="text-xs text-[#94A3B8]">(optional)</span>
                  </Label>
                  <Input
                    id="wl-name"
                    name="name"
                    type="text"
                    autoComplete="name"
                    placeholder="Alex Taylor"
                    value={form.name}
                    onChange={(e) => updateField('name', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="wl-company" className="mb-1.5">
                    Company or team <span className="text-xs text-[#94A3B8]">(optional)</span>
                  </Label>
                  <Input
                    id="wl-company"
                    name="company"
                    type="text"
                    autoComplete="organization"
                    placeholder="Northgate Digital Ltd"
                    value={form.company}
                    onChange={(e) => updateField('company', e.target.value)}
                  />
                </div>
              </div>

              {/* Privacy notice acknowledgement */}
              <div className="space-y-3 rounded-xl border border-[#243049] bg-[#0B1220] p-4">
                <label className="flex cursor-pointer items-start gap-3 text-sm text-[#E2E8F0]">
                  <input
                    id="wl-privacy"
                    type="checkbox"
                    checked={form.privacy_consent}
                    aria-invalid={Boolean(fieldErrors.privacy_consent)}
                    aria-describedby={fieldErrors.privacy_consent ? 'wl-privacy-error' : undefined}
                    onChange={(e) => updateField('privacy_consent', e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#33415E] accent-[#6366F1]"
                  />
                  <span>
                    I acknowledge the{' '}
                    <Link to="/privacy" className="text-[#22D3EE] underline hover:text-[#67E8F9]">
                      Privacy Notice ({privacyNoticeVersion})
                    </Link>{' '}
                    and ask Regina Cloud to record my early-access request so you can notify me
                    when proposed plans become available. <span className="text-[#22D3EE]">*</span>
                  </span>
                </label>
                {fieldErrors.privacy_consent && (
                  <p id="wl-privacy-error" role="alert" className="text-xs text-[#FCA5A5]">
                    {fieldErrors.privacy_consent}
                  </p>
                )}

                <label className="flex cursor-pointer items-start gap-3 border-t border-[#1E293B] pt-3 text-sm text-[#CBD5E1]">
                  <input
                    id="wl-marketing"
                    type="checkbox"
                    checked={form.marketing_consent}
                    onChange={(e) => updateField('marketing_consent', e.target.checked)}
                    className="mt-1 h-4 w-4 rounded border-[#33415E] accent-[#6366F1]"
                  />
                  <span>
                    Optional: send me occasional product updates and user-research interview
                    invitations. You can withdraw consent at any time.
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* STEP 2: Needs (all optional, skippable) */}
          {step === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#1E293B] bg-[#0B1220] px-4 py-2.5 text-xs text-[#CBD5E1]">
                <span>All fields in this step are optional—share what helps us tailor our launch.</span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="shrink-0 font-semibold text-[#22D3EE] hover:underline"
                >
                  Skip step →
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="wl-product" className="mb-1.5">
                    Primary product of interest
                  </Label>
                  <Select
                    id="wl-product"
                    value={form.product_slug}
                    onChange={(e) => {
                      updateField('product_slug', e.target.value);
                      updateField('plan_slug', '');
                    }}
                  >
                    <option value="">Select a product (optional)</option>
                    {products.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name} ({p.price_display})
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="wl-plan" className="mb-1.5">
                    Proposed plan
                  </Label>
                  <Select
                    id="wl-plan"
                    value={form.plan_slug}
                    onChange={(e) => updateField('plan_slug', e.target.value)}
                  >
                    <option value="">Choose a plan (optional)</option>
                    {filteredPlans.map((pl) => (
                      <option key={pl.slug} value={pl.slug}>
                        {pl.name} — {pl.price_label}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="wl-provider" className="mb-1.5">
                    Current hosting provider
                  </Label>
                  <Select
                    id="wl-provider"
                    value={form.current_provider}
                    onChange={(e) => updateField('current_provider', e.target.value)}
                  >
                    <option value="">Select provider (optional)</option>
                    {CURRENT_PROVIDERS.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <Label htmlFor="wl-spend" className="mb-1.5">
                    Current monthly cloud spend (£ GBP)
                  </Label>
                  <Input
                    id="wl-spend"
                    type="number"
                    min={0}
                    max={500000}
                    placeholder="e.g. 120"
                    value={form.monthly_spend_gbp}
                    onChange={(e) => updateField('monthly_spend_gbp', e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="wl-region" className="mb-1.5">
                  Preferred region
                </Label>
                <Select
                  id="wl-region"
                  value={form.preferred_region}
                  onChange={(e) => updateField('preferred_region', e.target.value)}
                >
                  {REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="wl-resources" className="mb-1.5">
                  Target resources or workload notes
                </Label>
                <Input
                  id="wl-resources"
                  type="text"
                  placeholder="e.g. 4 vCPU, 8 GB RAM, 100 GB NVMe, Docker + PostgreSQL"
                  value={form.desired_resources}
                  onChange={(e) => updateField('desired_resources', e.target.value)}
                />
                {resolvedConfigId && (
                  <p className="mt-1.5 text-xs text-[#6EE7B7]">
                    Linked to your saved configurator estimate ({resolvedConfigId.slice(0, 8)}).
                  </p>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: Purchase Intent */}
          {step === 2 && (
            <fieldset className="space-y-3">
              <legend className="text-base font-semibold text-[#F8FAFC]">
                When would you be ready to purchase this service?{' '}
                <span className="text-[#22D3EE]">*</span>
              </legend>
              <p className="text-xs text-[#94A3B8]">
                This helps us distinguish immediate launch demand from longer-term research.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {PURCHASE_INTENTS.map((intent) => {
                  const selected = form.purchase_intent === intent;
                  return (
                    <label
                      key={intent}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-xl border p-4 text-sm font-medium transition-colors motion-reduce:transition-none',
                        selected
                          ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#F8FAFC]'
                          : 'border-[#33415E] bg-[#0B1220] text-[#CBD5E1] hover:border-[#6366F1]',
                      )}
                    >
                      <input
                        type="radio"
                        name="purchase_intent"
                        value={intent}
                        checked={selected}
                        onChange={() => updateField('purchase_intent', intent)}
                        className="h-4 w-4 accent-[#22D3EE]"
                      />
                      <span>{PURCHASE_INTENT_LABELS[intent]}</span>
                    </label>
                  );
                })}
              </div>

              {fieldErrors.purchase_intent && (
                <p role="alert" className="text-xs text-[#FCA5A5]">
                  {fieldErrors.purchase_intent}
                </p>
              )}
            </fieldset>
          )}

          {/* STEP 4: Feedback & Submit */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="wl-feedback" className="mb-1.5 text-base font-semibold">
                  What is your biggest frustration with your current hosting provider?
                </Label>
                <p className="mb-2 text-xs text-[#94A3B8]">
                  Optional—examples include unpredictable egress charges, USD currency swings,
                  slow CI runners, or complex IAM tooling.
                </p>
                <Textarea
                  id="wl-feedback"
                  placeholder="Share any billing, performance, regional, or developer-experience pain points..."
                  value={form.feedback_message}
                  onChange={(e) => updateField('feedback_message', e.target.value)}
                />
              </div>

              <div className="rounded-xl border border-[#243049] bg-[#0B1220] p-4 text-xs text-[#CBD5E1]">
                <div className="font-semibold text-[#F8FAFC]">Review before submitting</div>
                <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                  <div>Email: {form.email}</div>
                  <div>
                    Intent:{' '}
                    {form.purchase_intent
                      ? PURCHASE_INTENT_LABELS[form.purchase_intent]
                      : 'Not selected'}
                  </div>
                  <div>Product: {form.product_slug || 'General early access'}</div>
                  <div>Region: {form.preferred_region || 'No preference'}</div>
                </div>
              </div>
            </div>
          )}

          {/* Navigation Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E293B] pt-4">
            {step > 0 ? (
              <Button type="button" variant="secondary" onClick={handleBack}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </Button>
            ) : (
              <span className="text-xs text-[#94A3B8]">Deduplicated automatically by email</span>
            )}

            {step < 3 ? (
              <Button type="button" onClick={handleNext}>
                Continue
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button type="submit" disabled={submitting}>
                {submitting ? 'Saving your request...' : 'Complete Early-Access Registration'}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
