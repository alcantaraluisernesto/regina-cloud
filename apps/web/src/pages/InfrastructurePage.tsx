import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonVariants,
} from '@regina/ui';
import { ArrowRight, Globe2, Lock, Server, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useDocumentMeta } from '../lib/seo';

const REGIONS = [
  {
    name: 'Nuremberg, Germany',
    status: 'Active pilot host',
    variant: 'success' as const,
    detail:
      'Currently hosts this early-access validation website, Fastify API, TLS termination via Caddy, and isolated PostgreSQL/Directus storage.',
  },
  {
    name: 'London, United Kingdom',
    status: 'Proposed primary UK region',
    variant: 'cyan' as const,
    detail:
      'Planned first UK region for domestic low-latency compute, GBP billing, and UK data residency—subject to validated early-access demand.',
  },
  {
    name: 'Manchester, United Kingdom',
    status: 'Proposed secondary UK region',
    variant: 'indigo' as const,
    detail:
      'Evaluated as a regional UK diversity option depending on customer demand from northern UK teams and SMEs.',
  },
  {
    name: 'Frankfurt & Amsterdam, EU',
    status: 'Proposed European regions',
    variant: 'neutral' as const,
    detail:
      'Proposed mainland EU compute locations for teams needing EU data residency alongside UK availability.',
  },
];

export function InfrastructurePage() {
  useDocumentMeta(
    'Infrastructure · Transparent Regional Roadmap | Regina Cloud',
    'Honest overview of Regina Cloud current Nuremberg pilot hosting, proposed London and European launch regions, and security principles.',
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      <div className="max-w-3xl">
        <Badge variant="success">
          <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
          Infrastructure Transparency
        </Badge>
        <h1 className="mt-3 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
          Transparent about where we run today—and where we plan to launch
        </h1>
        <p className="mt-4 text-lg leading-relaxed text-[#CBD5E1]">
          Regina Cloud does not claim owned datacentres or fabricated uptime SLAs during early
          access. Our current validation platform runs in Germany, while London and wider UK &amp;
          European locations are proposed launch regions prioritised by real demand.
        </p>
      </div>

      {/* Regional cards */}
      <section className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
        {REGIONS.map((region) => (
          <Card key={region.name}>
            <CardHeader>
              <Badge variant={region.variant} className="w-fit">
                {region.status}
              </Badge>
              <CardTitle className="mt-3 text-2xl">{region.name}</CardTitle>
              <CardDescription>{region.detail}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>

      {/* Engineering principles */}
      <section className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card>
          <CardHeader>
            <Server className="h-6 w-6 text-[#22D3EE]" aria-hidden="true" />
            <CardTitle className="mt-3">Demand-led hardware procurement</CardTitle>
            <CardDescription>
              We validate exact vCPU, RAM, NVMe, GPU, and Android build runner preferences before
              purchasing servers or colocation capacity.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <Lock className="h-6 w-6 text-[#22D3EE]" aria-hidden="true" />
            <CardTitle className="mt-3">Zero public database exposure</CardTitle>
            <CardDescription>
              Internal services bind strictly to loopback or private container networks behind HTTPS
              reverse proxying, least-privilege API tokens, and endpoint rate limits.
            </CardDescription>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader>
            <ShieldCheck className="h-6 w-6 text-[#10B981]" aria-hidden="true" />
            <CardTitle className="mt-3">Honest metrics &amp; privacy</CardTitle>
            <CardDescription>
              No third-party ad trackers, no personal data in analytics events, and explicit UK GDPR
              consent timestamps for every early-access signup.
            </CardDescription>
          </CardHeader>
        </Card>
      </section>

      <Card className="mt-14 border-[#364466] bg-[#0D1526]">
        <CardContent className="flex flex-col items-start justify-between gap-6 p-8 md:flex-row md:items-center">
          <div>
            <h2 className="text-2xl font-bold text-[#F8FAFC]">
              Which region matters most for your workloads?
            </h2>
            <p className="mt-1 text-sm text-[#CBD5E1]">
              Tell us your preferred location and latency requirements when joining early access.
            </p>
          </div>
          <Link to="/waitlist" className={buttonVariants({ variant: 'primary', size: 'lg' })}>
            Share Region Preference
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
