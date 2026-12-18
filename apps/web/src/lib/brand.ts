export const BRAND_NAME =
  (typeof import.meta !== 'undefined' &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_BRAND_NAME?.trim()) ||
  'Deployfin';

export const SITE_URL = (
  (typeof import.meta !== 'undefined' &&
    (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_SITE_URL?.trim()) ||
  'https://preview.167-233-144-148.sslip.io'
).replace(/\/+$/, '');

export const IS_PREPROD_NOINDEX =
  String(
    (typeof import.meta !== 'undefined' &&
      (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_PREPROD_NOINDEX) ||
      '',
  ).toLowerCase() === 'true';

export const SITE_LOCALE = 'en-GB';
export const OG_LOCALE = 'en_GB';
export const OG_HOME_IMAGE_PATH = '/og/home.png';
export const OG_HOME_IMAGE_ALT = `${BRAND_NAME} server proposal showing an example £14.99 monthly estimate`;

export interface RouteSeoMeta {
  path: string;
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
  noindex?: boolean;
  includeJsonLd?: boolean;
}

export const PUBLIC_CANONICAL_ROUTES: RouteSeoMeta[] = [
  {
    path: '/',
    title: `${BRAND_NAME} — Cloud Server Planner for Developers`,
    description:
      'Describe your app, compare proposed VPS plans in GBP and preview a server setup. Try the simulation without a card or join the early-access list.',
    ogTitle: `Plan your cloud server with ${BRAND_NAME}`,
    ogDescription: 'Preview your stack and monthly cost in GBP. Simulation only.',
    includeJsonLd: true,
  },
  {
    path: '/pricing',
    title: `VPS Pricing in GBP & Server Calculator | ${BRAND_NAME}`,
    description:
      'Compare Cloud VPS plans in GBP (40 GB to 320 GB SSD), inspect transparent managed stack add-ons, and explore proposed UK & EU early-access services.',
  },
  {
    path: '/products',
    title: `Cloud Products & Proposed Services | ${BRAND_NAME}`,
    description:
      'Explore simulated Cloud VPS plans alongside proposed pre-launch Dedicated Servers, GPU Cloud, Android Build Cloud, and Private Cloud services in GBP.',
  },
  {
    path: '/products/cloud-vps',
    title: `Compare Cloud VPS Plans for Developers | ${BRAND_NAME}`,
    description:
      'Compare Starter, Developer, Professional, and Business Cloud VPS specifications and monthly GBP estimates in simulation mode.',
  },
  {
    path: '/products/dedicated-servers',
    title: `Dedicated Servers — Early Access | ${BRAND_NAME}`,
    description:
      'Review proposed bare-metal Dedicated Server specifications in GBP for UK & European workloads and register early-access interest.',
  },
  {
    path: '/products/gpu-cloud',
    title: `GPU Cloud — Early Access | ${BRAND_NAME}`,
    description:
      'Inspect proposed hourly GPU Cloud rates in GBP for AI inference and fine-tuning pipelines in Europe and the UK.',
  },
  {
    path: '/products/android-build-cloud',
    title: `Android Build Cloud — Early Access | ${BRAND_NAME}`,
    description:
      'Register early-access interest for proposed remote Gradle compilation, shared build caches, pre-installed Android SDK images, and dedicated CI runners from £49/month.',
  },
  {
    path: '/products/private-cloud',
    title: `Private Cloud — Early Access | ${BRAND_NAME}`,
    description:
      'Review proposed isolated Private Cloud compute clusters billed in GBP for UK & European engineering teams.',
  },
  {
    path: '/infrastructure',
    title: `Infrastructure & Regional Roadmap | ${BRAND_NAME}`,
    description:
      'Transparent overview of the current Nuremberg pilot host, proposed London and European launch regions, and security architecture.',
  },
  {
    path: '/about',
    title: `About ${BRAND_NAME} — Early-Access Validation`,
    description:
      'Learn why we validate UK and European developer cloud demand in GBP before procuring hardware, and share anonymous hosting feedback.',
  },
  {
    path: '/waitlist',
    title: `Join the Cloud Hosting Waitlist | ${BRAND_NAME}`,
    description:
      'Register early-access interest in proposed UK & European cloud plans in GBP. No payment card or binding reservation required.',
  },
  {
    path: '/privacy',
    title: `Privacy Notice (UK GDPR) | ${BRAND_NAME}`,
    description:
      'How early-access registration data, UK GDPR consent records, and privacy-preserving first-party analytics are stored and protected.',
  },
];

export const PRIVATE_ROUTES_META: RouteSeoMeta[] = [
  {
    path: '/auth',
    title: `Sign In or Create Account | ${BRAND_NAME}`,
    description:
      'Access the simulation cloud workspace using synthetic test credentials. Separated from the V1 early-access waitlist.',
    noindex: true,
  },
  {
    path: '/dashboard',
    title: `Cloud Workspace | ${BRAND_NAME}`,
    description:
      'Plan a server in GBP, review AI or manual configurations, and observe simulated provisioning jobs.',
    noindex: true,
  },
  {
    path: '/admin',
    title: `Validation Metrics | ${BRAND_NAME}`,
    description: 'Restricted commercial validation metrics panel.',
    noindex: true,
  },
  {
    path: '/admin/integrations',
    title: `Admin Integrations & Runtime Controls | ${BRAND_NAME}`,
    description: 'Restricted write-only integration vault and simulation runtime controls.',
    noindex: true,
  },
];

export const NOT_FOUND_META: RouteSeoMeta = {
  path: '/404',
  title: `Page Not Found | ${BRAND_NAME}`,
  description: 'The requested page could not be found.',
  noindex: true,
};

export function getRouteMeta(pathname: string): RouteSeoMeta {
  const clean = pathname === '/' ? '/' : pathname.replace(/\/+$/, '');
  const match =
    PUBLIC_CANONICAL_ROUTES.find((r) => r.path === clean) ||
    PRIVATE_ROUTES_META.find((r) => r.path === clean);
  return match || { ...NOT_FOUND_META, path: clean };
}

/**
 * Verified-only structured data (WebSite + Organization).
 * Strictly omits unverified reviews, ratings, commercial availability, or fake offers.
 */
export function buildVerifiedJsonLd(siteUrl: string = SITE_URL): Record<string, unknown> {
  const cleanUrl = siteUrl.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': `${cleanUrl}/#organization`,
        name: BRAND_NAME,
        url: `${cleanUrl}/`,
        logo: `${cleanUrl}/icon-512.png`,
        description:
          'Cloud server planner and early-access validation platform in GBP for UK and European developers.',
      },
      {
        '@type': 'WebSite',
        '@id': `${cleanUrl}/#website`,
        name: BRAND_NAME,
        url: `${cleanUrl}/`,
        inLanguage: SITE_LOCALE,
        publisher: {
          '@id': `${cleanUrl}/#organization`,
        },
      },
    ],
  };
}
