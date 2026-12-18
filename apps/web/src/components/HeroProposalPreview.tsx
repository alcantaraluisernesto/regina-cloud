import { Button, cn } from '@regina/ui';
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import type { NormalizedV2Plan } from '../lib/catalog-adapter';

interface HeroProposalPreviewProps {
  plans?: NormalizedV2Plan[];
}

const BUDGET_LIMIT_MINOR = 2000; // £20.00 / month example prompt

export function HeroProposalPreview({ plans = [] }: HeroProposalPreviewProps) {
  const [selectedSlug, setSelectedSlug] = React.useState<'starter' | 'developer'>('starter');
  const [showDetail, setShowDetail] = React.useState(false);
  const [animRun, setAnimRun] = React.useState(0);
  const panelRef = React.useRef<HTMLDivElement>(null);

  const starterFromApi = plans.find((p) => p.slug === 'starter');
  const developerFromApi = plans.find((p) => p.slug === 'developer');

  const activeExample =
    selectedSlug === 'starter'
      ? {
          name: starterFromApi?.name || 'Starter',
          location: starterFromApi?.primaryLocationLabel || 'Nuremberg',
          spec: starterFromApi
            ? `${starterFromApi.vcpu} vCPU · ${starterFromApi.ramGb} GB RAM · ${starterFromApi.diskGb} GB SSD`
            : '2 vCPU · 4 GB RAM · 40 GB SSD',
          costBreakdown: starterFromApi
            ? `${starterFromApi.monthlyPriceLabel} + ${starterFromApi.managedStackLabel}`
            : '£9.99 + £5.00',
          totalLabel: starterFromApi
            ? `${starterFromApi.totalWithManagedLabel} / month`
            : '£14.99 / month',
          totalMinor: starterFromApi?.totalWithManagedMinor ?? 1499,
        }
      : {
          name: developerFromApi?.name || 'Developer',
          location: developerFromApi?.primaryLocationLabel || 'Nuremberg',
          spec: developerFromApi
            ? `${developerFromApi.vcpu} vCPU · ${developerFromApi.ramGb} GB RAM · ${developerFromApi.diskGb} GB SSD`
            : '4 vCPU · 8 GB RAM · 80 GB SSD',
          costBreakdown: developerFromApi
            ? `${developerFromApi.monthlyPriceLabel} + ${developerFromApi.managedStackLabel}`
            : '£19.99 + £5.00',
          totalLabel: developerFromApi
            ? `${developerFromApi.totalWithManagedLabel} / month`
            : '£24.99 / month',
          totalMinor: developerFromApi?.totalWithManagedMinor ?? 2499,
        };

  const overBudget = activeExample.totalMinor > BUDGET_LIMIT_MINOR;

  const focusProposalOnNarrowViewport = () => {
    if (typeof window === 'undefined') return;
    if (window.innerWidth < 760 && panelRef.current) {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      panelRef.current.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  };

  const handleTogglePlan = () => {
    setSelectedSlug((prev) => (prev === 'starter' ? 'developer' : 'starter'));
    setAnimRun((n) => n + 1);
  };

  const handleToggleDetail = () => {
    const next = !showDetail;
    setShowDetail(next);
    setAnimRun((n) => n + 1);
    if (next) {
      focusProposalOnNarrowViewport();
    }
  };

  return (
    <section
      aria-labelledby="hero-heading"
      className="df-hero-shell border-b border-[#335058] bg-[#07191F] py-8 sm:py-12 lg:py-16"
    >
      <div className="df-container">
        <div className="rounded-[22px] border border-[#335058] bg-[#0B2027]/70 p-5 sm:p-8 lg:p-10">
          {/* Preview framing bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#335058] pb-4">
            <p className="df-tag text-[#80F1CC]">Cloud workspace / Preview</p>
            <span className="df-tag inline-flex items-center gap-2 rounded-full border border-[#80F1CC]/40 bg-[#80F1CC]/10 px-3 py-1 text-[#80F1CC]">
              <span className="h-2 w-2 rounded-full bg-[#80F1CC]" aria-hidden="true" />
              Simulation only
            </span>
          </div>

          {/* Responsive 2-col grid (container query stacks cleanly below 760px) */}
          <div className="df-hero-grid pt-6 sm:pt-8">
            <div className="min-w-0 space-y-5">
              <h1 id="hero-heading" className="df-hero-title text-[#F3F9F7]">
                Describe your app.
                <br />
                <em className="not-italic text-[#80F1CC]">See the cost.</em>
              </h1>

              <p className="df-measure text-base leading-relaxed text-[#BDD1D6] sm:text-lg">
                Explore a server setup for your stack and budget in GBP. No card required. No live
                servers.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  variant="primary"
                  aria-expanded={showDetail}
                  aria-controls="hero-proposal-detail"
                  onClick={handleToggleDetail}
                >
                  {showDetail ? 'Hide details' : 'Review example'}
                </Button>

                <Button type="button" variant="secondary" onClick={handleTogglePlan}>
                  {selectedSlug === 'starter' ? 'Try Developer' : 'Try Starter'}
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 pt-1 text-sm">
                <Link
                  to="/dashboard"
                  className="inline-flex min-h-12 items-center gap-1.5 font-semibold text-[#80F1CC] underline decoration-[#80F1CC]/50 underline-offset-4 hover:text-[#F3F9F7]"
                >
                  Plan a server in workspace
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to="/waitlist"
                  className="inline-flex min-h-12 items-center text-[#BDD1D6] underline decoration-[#42606A] underline-offset-4 hover:text-[#F3F9F7]"
                >
                  Join early-access waitlist
                </Link>
              </div>
            </div>

            {/* Interactive Proposal Panel (mounted permanently to preserve aria-live announcements) */}
            <div
              ref={panelRef}
              id="hero-proposal-panel"
              aria-live="polite"
              aria-atomic="false"
              className={cn(
                'df-tabular min-w-0 rounded-[18px] border border-[#42606A] bg-[#112A32] p-5 shadow-[0_20px_52px_rgba(0,0,0,0.25)] max-sm:shadow-none sm:p-7',
                animRun === 0 ? '' : animRun % 2 === 1 ? 'df-play-a' : 'df-play-b',
              )}
            >
              <div className="df-tag text-[#80F1CC]">01 / Request</div>
              <div className="my-4 ml-4 rounded-[15px] rounded-br-[2px] bg-[#213D47] px-4 py-3.5 text-sm leading-relaxed text-[#F3F9F7] sm:ml-8 sm:text-[15px]">
                I need Spring Boot, PostgreSQL and Docker for under £20 a month.
              </div>

              <div className="df-tag mt-5 text-[#80F1CC]">02 / Proposed setup</div>

              <div className="mt-2 divide-y divide-[#36515A]">
                <div
                  className="df-row flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  style={{ '--i': 0 } as React.CSSProperties}
                >
                  <strong className="font-semibold text-[#F3F9F7]">{activeExample.name}</strong>
                  <span className="text-[#BDD1D6]">{activeExample.location} · Ubuntu</span>
                </div>

                <div
                  className="df-row py-3 text-sm text-[#F3F9F7]"
                  style={{ '--i': 1 } as React.CSSProperties}
                >
                  {activeExample.spec}
                </div>

                <div
                  className="df-row flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                  style={{ '--i': 2 } as React.CSSProperties}
                >
                  <span className="text-[#BDD1D6]">Server + managed stack</span>
                  <strong className="font-semibold text-[#F3F9F7]">
                    {activeExample.costBreakdown}
                  </strong>
                </div>

                <div
                  className="df-row flex flex-wrap items-center justify-between gap-2 py-3.5 text-sm"
                  style={{ '--i': 3 } as React.CSSProperties}
                >
                  <strong className="text-base font-bold text-[#F3F9F7]">
                    {activeExample.totalLabel}
                  </strong>
                  <span
                    className={cn(
                      'df-tag inline-flex items-center gap-1.5',
                      overBudget ? 'text-[#FFCD88]' : 'text-[#80F1CC]',
                    )}
                  >
                    {overBudget ? (
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    {overBudget ? 'Over budget' : 'Within budget'}
                  </span>
                </div>
              </div>

              <p
                id="hero-proposal-detail"
                hidden={!showDetail}
                className="mt-4 rounded-[10px] border border-[#335058] bg-[#07191F]/80 p-3.5 text-sm leading-relaxed text-[#BDD1D6]"
              >
                Example only. Backups and IPv4 excluded. Confirm Java version and add a public SSH
                key before continuing.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
