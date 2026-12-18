import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Select,
  buttonVariants,
} from '@regina/ui';
import {
  ArrowLeft,
  ArrowRight,
  Cpu,
  Database,
  GitBranch,
  Layers,
  Server,
  Smartphone,
  Terminal,
  TestTube2,
} from 'lucide-react';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { WaitlistWizard } from '../components/WaitlistWizard';
import { trackEvent } from '../lib/analytics';
import { useDocumentMeta } from '../lib/seo';

const CAPABILITIES = [
  {
    icon: Cpu,
    title: 'Remote Gradle compilation',
    description:
      'Offload CPU- and RAM-intensive Kotlin, KSP, and Jetpack Compose builds from developer laptops onto dedicated high-core European & proposed UK hosts.',
  },
  {
    icon: Database,
    title: 'Shared remote build cache',
    description:
      'Proposed low-latency regional Gradle remote build cache so CI pipelines and teammates reuse compiled module outputs automatically.',
  },
  {
    icon: Smartphone,
    title: 'Pre-installed Android SDK & NDK',
    description:
      'Proposed pinned images with Android SDK platforms, Build-Tools, NDK, and JDK versions ready without lengthy container bootstrap steps.',
  },
  {
    icon: GitBranch,
    title: 'CI/CD pipeline integration',
    description:
      'Proposed runners and remote execution connectors for GitHub Actions, GitLab CI, Bitrise, and Jenkins workflows.',
  },
  {
    icon: Server,
    title: 'Dedicated build machines',
    description:
      'Proposed single-tenant high-memory build workers (32–64 GB RAM, fast NVMe) to prevent throttling and OOM daemon kills.',
  },
  {
    icon: Layers,
    title: 'Parallel multi-module builds',
    description:
      'Scale concurrent PR verification and release bundle jobs without queueing behind noisy shared CI pools.',
  },
  {
    icon: TestTube2,
    title: 'Automated test execution',
    description:
      'Proposed support for JUnit, Robolectric, and headless Android emulator instrumentation suites inside isolated build jobs.',
  },
];

export function AndroidBuildCloudPage() {
  const [teamSize, setTeamSize] = React.useState('3–10 Android engineers');
  const [buildDuration, setBuildDuration] = React.useState('10–20 minutes');
  const [ciProvider, setCiProvider] = React.useState('GitHub Actions');
  const [moduleCount, setModuleCount] = React.useState('20–60 Gradle modules');

  useDocumentMeta(
    'Android Build Cloud · Proposed Remote Gradle Compilation | Regina Cloud',
    'Register early-access interest for proposed remote Gradle compilation, shared build cache, Android SDK images, dedicated CI runners, and parallel Android builds from £49/month.',
  );

  React.useEffect(() => {
    trackEvent('product_view', {
      product_slug: 'android-build-cloud',
      path: '/products/android-build-cloud',
    });
  }, []);

  const resourceSummary = `Android Build Cloud profile: ${teamSize}, ${moduleCount}, typical clean/CI build ${buildDuration}, CI: ${ciProvider}`;

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      <Link
        to="/products"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[#94A3B8] hover:text-[#22D3EE]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to all products
      </Link>

      {/* Hero */}
      <div className="mt-6 grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="cyan">Proposed Specialist Product</Badge>
            <Badge variant="indigo">From £49/month (Experimental)</Badge>
          </div>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-[#F8FAFC] sm:text-5xl">
            Android Build Cloud for faster Gradle compilation.
          </h1>
          <p className="mt-4 text-lg leading-relaxed text-[#CBD5E1]">
            We are validating demand for a dedicated UK &amp; European Android build platform:
            remote Gradle compilation, shared build caches, pre-installed Android SDKs, dedicated
            machines, parallel builds, and automated tests—billed transparently in GBP.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#android-waitlist"
              className={buttonVariants({ variant: 'primary', size: 'lg' })}
            >
              Join Android Build Early Access
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link
              to="/pricing"
              className={buttonVariants({ variant: 'secondary', size: 'lg' })}
            >
              Compare GBP Plans
            </Link>
          </div>
        </div>

        {/* Illustrative Future CLI Preview (explicitly non-executing) */}
        <Card className="border-[#364466] bg-[#0B1220] lg:col-span-5">
          <CardHeader className="border-b border-[#1E293B] pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold text-[#22D3EE]">
                <Terminal className="h-4 w-4" aria-hidden="true" />
                ILLUSTRATIVE FUTURE CLI EXAMPLE
              </span>
              <Badge variant="neutral">Concept only</Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              These commands illustrate our proposed future CLI workflow. No remote builds are
              executed on this early-access site.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <pre className="overflow-x-auto rounded-xl border border-[#1E293B] bg-[#060A11] p-4 font-mono text-sm leading-7 text-[#E2E8F0]">
              <code>
                <span className="text-[#94A3B8]"># Proposed future CLI commands (concept preview)</span>
                {'\n'}
                <span className="text-[#22D3EE]">$</span> regina login
                {'\n'}
                <span className="text-[#22D3EE]">$</span> regina build assembleDebug
                {'\n'}
                <span className="text-[#22D3EE]">$</span> regina build bundleRelease
              </code>
            </pre>
            <p className="mt-3 text-xs leading-relaxed text-[#94A3B8]">
              Interested in direct Gradle remote cache or self-hosted GitHub Actions runners instead
              of a CLI wrapper? Let us know in the form below.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Capabilities grid */}
      <section className="mt-16">
        <Badge variant="neutral">Proposed Scope</Badge>
        <h2 className="mt-3 text-3xl font-bold tracking-tight text-[#F8FAFC]">
          What we are evaluating for Android engineering teams
        </h2>
        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <Card key={cap.title}>
                <CardHeader>
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#33415E] bg-[#0B1220] text-[#22D3EE]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <CardTitle className="mt-3 text-lg">{cap.title}</CardTitle>
                  <CardDescription>{cap.description}</CardDescription>
                </CardHeader>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Team build profile selector feeding into real waitlist */}
      <section className="mt-16 grid grid-cols-1 gap-8 lg:grid-cols-12" id="android-waitlist">
        <Card className="lg:col-span-5">
          <CardHeader>
            <Badge variant="indigo" className="w-fit">Optional Build Profile</Badge>
            <CardTitle className="mt-2 text-xl">Describe your Android build workload</CardTitle>
            <CardDescription>
              Selecting your current setup pre-fills the workload notes in the early-access form so
              we can prioritise the right hardware and Gradle caching model.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="ab-team" className="mb-1.5">Android team size</Label>
              <Select id="ab-team" value={teamSize} onChange={(e) => setTeamSize(e.target.value)}>
                <option>Solo developer / indie</option>
                <option>3–10 Android engineers</option>
                <option>11–30 Android engineers</option>
                <option>30+ Android engineers</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-modules" className="mb-1.5">Repository size</Label>
              <Select
                id="ab-modules"
                value={moduleCount}
                onChange={(e) => setModuleCount(e.target.value)}
              >
                <option>1–19 Gradle modules</option>
                <option>20–60 Gradle modules</option>
                <option>60–150 Gradle modules</option>
                <option>150+ Gradle modules</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-duration" className="mb-1.5">Current clean / CI build time</Label>
              <Select
                id="ab-duration"
                value={buildDuration}
                onChange={(e) => setBuildDuration(e.target.value)}
              >
                <option>Under 5 minutes</option>
                <option>5–10 minutes</option>
                <option>10–20 minutes</option>
                <option>20+ minutes</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-ci" className="mb-1.5">Primary CI/CD provider</Label>
              <Select id="ab-ci" value={ciProvider} onChange={(e) => setCiProvider(e.target.value)}>
                <option>GitHub Actions</option>
                <option>GitLab CI</option>
                <option>Bitrise</option>
                <option>CircleCI</option>
                <option>Jenkins / Self-hosted</option>
                <option>Other</option>
              </Select>
            </div>

            <div className="rounded-xl border border-[#243049] bg-[#0B1220] p-3.5 text-xs text-[#CBD5E1]">
              <div className="font-semibold text-[#22D3EE]">Summary attached to registration</div>
              <p className="mt-1">{resourceSummary}</p>
            </div>
          </CardContent>
        </Card>

        <div className="lg:col-span-7">
          <WaitlistWizard
            defaultProductSlug="android-build-cloud"
            defaultPlanSlug="android-team"
            defaultDesiredResources={resourceSummary}
            sourcePage="/products/android-build-cloud"
            compactHeading="Register interest in Android Build Cloud"
          />
        </div>
      </section>
    </div>
  );
}
