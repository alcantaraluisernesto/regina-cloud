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

  useDocumentMeta(
    'About · Regina Cloud Early-Access Validation',
    'Learn why Regina Cloud is validating UK and European cloud demand in GBP before purchasing hardware, and share direct hosting feedback.',
  );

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
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <Badge variant="cyan">About Regina Cloud</Badge>
      <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
        Validating developer-first UK &amp; European cloud infrastructure
      </h1>

      <div className="mt-8 space-y-5 text-base leading-relaxed text-[#CBD5E1]">
        <p>
          Regina Cloud started with a practical question: why do UK and European developers still
          face unpredictable USD cloud invoices, punitive data-egress charges, or slow shared CI
          runners just to deploy straightforward Linux servers and Android builds?
        </p>
        <p>
          Rather than buying servers blindly or publishing inflated marketing promises, we are
          running an open commercial validation phase first. Every waitlist registration, saved
          resource configuration, and qualitative feedback note directly informs which services,
          hardware specs, and regions we invest in first.
        </p>
        <p>
          We commit to plain-spoken transparency: no fabricated customer testimonials, no invented
          SLAs, no dark-pattern marketing checkboxes, and zero charges during early access.
        </p>
      </div>

      {/* Standalone Feedback Form */}
      <Card className="mt-12 border-[#2B3958]">
        <CardHeader>
          <Badge variant="indigo" className="w-fit">Direct Feedback</Badge>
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
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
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
                  <Label htmlFor="fb-product" className="mb-1.5">Related service</Label>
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
                  <Label htmlFor="fb-provider" className="mb-1.5">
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
                <Label htmlFor="fb-message" className="mb-1.5">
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
