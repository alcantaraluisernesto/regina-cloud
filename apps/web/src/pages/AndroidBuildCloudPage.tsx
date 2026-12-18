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
import { getRouteMeta } from '../lib/brand';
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

  const meta = getRouteMeta('/products/android-build-cloud');
  useDocumentMeta({
    title: meta.title,
    description: meta.description,
    canonicalPath: '/products/android-build-cloud',
  });

  React.useEffect(() => {
    trackEvent('product_view', {
      product_slug: 'android-build-cloud',
      path: '/products/android-build-cloud',
    });
  }, []);

  const resourceSummary = `Android Build Cloud profile: ${teamSize}, ${moduleCount}, typical clean/CI build ${buildDuration}, CI: ${ciProvider}`;

  return (
    <div className="df-container py-12 lg:py-16">
      <Link
        to="/products"
        className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-[#BDD1D6] hover:text-[#80F1CC]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to all products
      </Link>

      {/* Hero */}
      <div className="mt-4 grid grid-cols-1 items-center gap-8 min-[900px]:grid-cols-12">
        <div className="space-y-4 min-[900px]:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="warn">V1 Proposed Specialist Product</Badge>
            <Badge variant="neutral">From £49/month (Experimental)</Badge>
          </div>
          <h1 className="df-display text-[#F3F9F7]">
            Android Build Cloud for faster Gradle compilation.
          </h1>
          <p className="df-measure text-base leading-relaxed text-[#BDD1D6] sm:text-lg">
            We are validating demand for a dedicated UK &amp; European Android build platform:
            remote Gradle compilation, shared build caches, pre-installed Android SDKs, dedicated
            machines, parallel builds, and automated tests—billed transparently in GBP.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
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

        {/* Illustrative Future CLI Preview */}
        <Card className="bg-[#0B2027] min-[900px]:col-span-5">
          <CardHeader className="border-b border-[#335058] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="df-tag inline-flex items-center gap-2 text-[#80F1CC]">
                <Terminal className="h-4 w-4" aria-hidden="true" />
                Illustrative future CLI
              </span>
              <Badge variant="neutral">Concept only</Badge>
            </div>
            <CardDescription className="mt-1 text-xs">
              These commands illustrate our proposed future CLI workflow. No remote builds are
              executed on this early-access site.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-5">
            <pre className="overflow-x-auto rounded-[12px] border border-[#335058] bg-[#07191F] p-4 font-mono text-sm leading-7 text-[#F3F9F7]">
              <code>
                <span className="text-[#8FAAB1]"># Proposed future CLI commands (concept preview)</span>
                {'\n'}
                <span className="text-[#80F1CC]">$</span> deployfin login
                {'\n'}
                <span className="text-[#80F1CC]">$</span> deployfin build assembleDebug
                {'\n'}
                <span className="text-[#80F1CC]">$</span> deployfin build bundleRelease
              </code>
            </pre>
            <p className="mt-3 text-xs leading-relaxed text-[#BDD1D6]">
              Prefer direct Gradle remote cache or self-hosted GitHub Actions runners instead of a
              CLI wrapper? Tell us in the registration form below.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Capabilities grid */}
      <section className="mt-16 border-t border-[#335058] pt-12">
        <Badge variant="neutral">Proposed Scope</Badge>
        <h2 className="df-h2 mt-3 text-[#F3F9F7]">
          What we are evaluating for Android engineering teams
        </h2>
        <div className="mt-8 grid grid-cols-1 gap-4 min-[600px]:grid-cols-2 min-[900px]:grid-cols-3">
          {CAPABILITIES.map((cap) => {
            const Icon = cap.icon;
            return (
              <Card key={cap.title}>
                <CardHeader>
                  <div className="flex h-11 w-11 items-center justify-center rounded-[10px] border border-[#42606A] bg-[#07191F] text-[#80F1CC]">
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

      {/* Team build profile selector + Waitlist */}
      <section
        className="mt-16 grid grid-cols-1 gap-8 border-t border-[#335058] pt-12 min-[900px]:grid-cols-12"
        id="android-waitlist"
      >
        <Card className="min-[900px]:col-span-5">
          <CardHeader>
            <Badge variant="mint" className="w-fit">
              Optional Build Profile
            </Badge>
            <CardTitle className="mt-2 text-xl">Describe your Android build workload</CardTitle>
            <CardDescription>
              Selecting your current setup pre-fills the workload notes in the early-access form so
              we can prioritise hardware and Gradle caching.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="ab-team" className="mb-2">
                Android team size
              </Label>
              <Select id="ab-team" value={teamSize} onChange={(e) => setTeamSize(e.target.value)}>
                <option>Solo developer / indie</option>
                <option>3–10 Android engineers</option>
                <option>11–30 Android engineers</option>
                <option>30+ Android engineers</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="ab-modules" className="mb-2">
                Repository size
              </Label>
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
              <Label htmlFor="ab-duration" className="mb-2">
                Current clean / CI build time
              </Label>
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
              <Label htmlFor="ab-ci" className="mb-2">
                Primary CI/CD provider
              </Label>
              <Select
                id="ab-ci"
                value={ciProvider}
                onChange={(e) => setCiProvider(e.target.value)}
              >
                <option>GitHub Actions</option>
                <option>GitLab CI</option>
                <option>Bitrise</option>
                <option>CircleCI</option>
                <option>Jenkins / Self-hosted</option>
                <option>Other</option>
              </Select>
            </div>

            <div className="rounded-[10px] border border-[#335058] bg-[#07191F] p-3.5 text-xs text-[#BDD1D6]">
              <div className="font-semibold text-[#80F1CC]">Summary attached to registration</div>
              <p className="mt-1">{resourceSummary}</p>
            </div>
          </CardContent>
        </Card>

        <div className="min-[900px]:col-span-7">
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
