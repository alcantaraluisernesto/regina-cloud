import { Badge, Card, CardContent, CardHeader, CardTitle } from '@regina/ui';
import { useCatalogue } from '../context/CatalogueContext';
import { BRAND_NAME, getRouteMeta } from '../lib/brand';
import { useDocumentMeta } from '../lib/seo';

export function PrivacyPage() {
  const { privacyNoticeVersion } = useCatalogue();
  const meta = getRouteMeta('/privacy');

  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/privacy',
  });

  return (
    <div className="df-container max-w-4xl py-12 lg:py-16">
      <Badge variant="mint">Privacy Notice · Version {privacyNoticeVersion}</Badge>
      <h1 className="df-display mt-4 text-[#F3F9F7]">Privacy &amp; Data Protection Notice</h1>
      <p className="df-measure mt-3 text-base text-[#BDD1D6]">
        Effective date: 18 December 2026 · Applies to the {BRAND_NAME} early-access validation and
        simulation programme in the United Kingdom and Europe.
      </p>

      <div className="mt-10 space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>1. What personal data we collect</CardTitle>
          </CardHeader>
          <CardContent className="df-measure space-y-3 text-sm leading-relaxed text-[#BDD1D6]">
            <p>
              When you register for early access, we collect your{' '}
              <strong className="text-[#F3F9F7]">email address</strong> (required) along with any
              optional details you choose to provide: name, company, preferred cloud product/plan,
              current hosting provider, approximate monthly spend in GBP, preferred region, purchase
              timeframe, resource configurations, and free-text feedback.
            </p>
            <p>
              We also record consent audit metadata: timestamp of submission, stated purpose (
              <code className="text-[#80F1CC]">early_access_waitlist</code>), Privacy Notice version
              (<code className="text-[#80F1CC]">{privacyNoticeVersion}</code>), and whether you
              opted in to separate marketing updates.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Purpose &amp; lawful basis (UK GDPR)</CardTitle>
          </CardHeader>
          <CardContent className="df-measure space-y-3 text-sm leading-relaxed text-[#BDD1D6]">
            <p>
              <strong className="text-[#F3F9F7]">Waitlist &amp; demand validation:</strong> We
              process your early-access submission at your request so we can aggregate demand for UK
              &amp; European services and notify you if your requested plans launch.
            </p>
            <p>
              <strong className="text-[#F3F9F7]">Separate optional marketing consent:</strong> We
              only send product updates or interview invitations if you explicitly tick the optional
              marketing consent box. Marketing consent is never required to register early-access
              interest.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Privacy-first analytics (zero personal data)</CardTitle>
          </CardHeader>
          <CardContent className="df-measure space-y-3 text-sm leading-relaxed text-[#BDD1D6]">
            <p>
              We measure page views, product views, configurator interactions, and funnel conversion
              using our own first-party endpoint (
              <code className="text-[#80F1CC]">POST /api/v1/events</code>). We do not use
              third-party advertising trackers or cross-site tracking pixels.
            </p>
            <p>
              Unique visitors are counted using a non-reversible server-salted HMAC-SHA256 hash. No
              raw IP addresses, email addresses, names, or phone numbers are permitted or stored in
              analytics event attributes.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>4. Hosting location, retention, and deletion rights</CardTitle>
          </CardHeader>
          <CardContent className="df-measure space-y-3 text-sm leading-relaxed text-[#BDD1D6]">
            <p>
              Data is currently stored in Nuremberg, Germany on encrypted-in-transit HTTPS
              infrastructure with private database networking (PostgreSQL is not reachable from the
              public Internet).
            </p>
            <p>
              <strong className="text-[#F3F9F7]">Retention period:</strong> Early-access waitlist
              records are retained for up to <strong className="text-[#F3F9F7]">12 months (365 days)</strong>{' '}
              from your last interaction, or deleted earlier if the early-access pilot concludes
              without launch or upon your deletion request.
            </p>
            <p>
              <strong className="text-[#F3F9F7]">Your rights:</strong> Under UK GDPR and EU GDPR,
              you have the right to access, rectify, export, or erase your personal data, and to
              withdraw marketing consent at any time. To request access or deletion of your
              early-access record, email{' '}
              <a
                href="mailto:privacy@deployfin.example"
                className="text-[#80F1CC] underline hover:text-[#F3F9F7]"
              >
                the {BRAND_NAME} validation team
              </a>{' '}
              from the registered address and we will erase your record within 14 days.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
