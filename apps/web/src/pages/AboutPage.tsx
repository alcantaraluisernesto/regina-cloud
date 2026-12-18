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
} from '@regina/ui';
import { CheckCircle2, Send } from 'lucide-react';
import * as React from 'react';
import { useCatalogue } from '../context/CatalogueContext';
import { trackEvent } from '../lib/analytics';
import { ApiError, submitFeedback } from '../lib/api';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

export function AboutPage() {
  const { products } = useCatalogue();
  const [productSlug, setProductSlug] = React.useState('cloud-vps');
  const [currentProvider, setCurrentProvider] = React.useState('');
  const [message, setMessage] = React.useState('');
  const [websiteUrl, setWebsiteUrl] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitted, setSubmitted] = React.useState(false);

  const meta = getRouteMeta('/about');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/about',
  });

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (message.trim().length < 3) {
      setError('Please write at least a short note before sending.');
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        product_slug: productSlug || null,
        category: 'general_feedback',
        message: message.trim(),
        current_provider: currentProvider.trim() || null,
        website_url: websiteUrl,
      });
      setSubmitted(true);
      setMessage('');
      setCurrentProvider('');
      trackEvent('feedback_submitted', { product_slug: productSlug || null });
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'Could not save your feedback right now. Please try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="df-container max-w-4xl py-12 lg:py-16">
      <Badge variant="mint">About {BRAND_NAME}</Badge>
      <h1 className="df-display mt-4 text-[#F3F9F7]">
        Validating developer-first UK &amp; European cloud infrastructure
      </h1>

      <div className="df-measure mt-8 space-y-5 text-base leading-relaxed text-[#BDD1D6]">
        <p>
          {BRAND_NAME} started with a practical question: why do UK and European developers still
          face unpredictable USD cloud invoices, punitive data-egress charges, or opaque instance
          tiers just to deploy straightforward Linux servers and Android builds?
        </p>
        <p>
          Rather than buying servers blindly or publishing inflated marketing promises, we run an
          open simulation and early-access validation workspace first. Every waitlist registration,
          saved resource configuration, and qualitative feedback note directly informs which
          services, hardware specs, and regions we prioritise first.
        </p>
        <p>
          We commit to plain-spoken transparency: no fabricated customer testimonials, no invented
          SLAs, no dark-pattern marketing checkboxes, and zero real charges in simulation mode.
        </p>
      </div>

      {/* Standalone Feedback Form */}
      <Card className="mt-12">
        <CardHeader>
          <Badge variant="neutral" className="w-fit">
            Direct Feedback
          </Badge>
          <CardTitle className="mt-2 text-2xl">
            Share a hosting frustration without signing up
          </CardTitle>
          <CardDescription>
            Prefer to leave anonymous product feedback without giving your email address? Use this
            form—it writes directly to our research log.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {submitted ? (
            <Alert variant="success">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-[#80F1CC]"
                  aria-hidden="true"
                />
                <div>
                  Thank you—your feedback has been recorded and will directly inform our launch
                  decisions.
                </div>
              </div>
            </Alert>
          ) : (
            <form onSubmit={(e) => void handleFeedbackSubmit(e)} className="space-y-4">
              <div className="hidden" aria-hidden="true">
                <label htmlFor="fb-website">Website</label>
                <input
                  id="fb-website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                />
              </div>

              {error && <Alert variant="error">{error}</Alert>}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="fb-product" className="mb-2">
                    Related service
                  </Label>
                  <Select
                    id="fb-product"
                    value={productSlug}
                    onChange={(e) => setProductSlug(e.target.value)}
                  >
                    {products.map((p) => (
                      <option key={p.slug} value={p.slug}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <Label htmlFor="fb-provider" className="mb-2">
                    Current provider (optional)
                  </Label>
                  <Input
                    id="fb-provider"
                    type="text"
                    placeholder="e.g. AWS, DigitalOcean, Hetzner"
                    value={currentProvider}
                    onChange={(e) => setCurrentProvider(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="fb-message" className="mb-2">
                  What is your biggest frustration with your current hosting provider?
                </Label>
                <Textarea
                  id="fb-message"
                  required
                  placeholder="Tell us what slows your team down or costs more than it should..."
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              <Button type="submit" disabled={submitting}>
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting ? 'Sending feedback...' : 'Send Anonymous Feedback'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
