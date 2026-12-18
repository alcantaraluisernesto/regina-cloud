import { useEffect } from 'react';
import {
  BRAND_NAME,
  IS_PREPROD_NOINDEX,
  OG_HOME_IMAGE_ALT,
  OG_HOME_IMAGE_PATH,
  OG_LOCALE,
  SITE_URL,
  buildVerifiedJsonLd,
} from './brand';

export interface DocumentMetaOptions {
  title: string;
  description: string;
  canonicalPath?: string;
  ogTitle?: string;
  ogDescription?: string;
  noindex?: boolean;
  includeJsonLd?: boolean;
}

function upsertMeta(selector: string, attrs: Record<string, string>) {
  let el = document.head.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    document.head.appendChild(el);
  }
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector(`link[rel="${rel}"]`) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

export function useDocumentMeta(
  titleOrOpts: string | DocumentMetaOptions,
  descriptionArg?: string,
) {
  const opts: DocumentMetaOptions =
    typeof titleOrOpts === 'string'
      ? { title: titleOrOpts, description: descriptionArg || '' }
      : titleOrOpts;

  const {
    title,
    description,
    canonicalPath,
    ogTitle,
    ogDescription,
    noindex = false,
    includeJsonLd = false,
  } = opts;

  useEffect(() => {
    document.title = title;

    const path =
      canonicalPath ??
      (typeof window !== 'undefined' ? window.location.pathname || '/' : '/');
    const normalizedPath = path === '/' ? '/' : path.replace(/\/+$/, '');
    const canonicalUrl = `${SITE_URL}${normalizedPath}`;
    const ogImageUrl = `${SITE_URL}${OG_HOME_IMAGE_PATH}`;
    const effectiveNoindex = noindex || IS_PREPROD_NOINDEX;

    upsertMeta('meta[name="description"]', { name: 'description', content: description });
    upsertMeta('meta[name="robots"]', {
      name: 'robots',
      content: effectiveNoindex ? 'noindex, nofollow' : 'index, follow',
    });

    if (!noindex) {
      upsertLink('canonical', canonicalUrl);
    } else {
      const existingCanonical = document.head.querySelector('link[rel="canonical"]');
      if (existingCanonical) existingCanonical.remove();
    }

    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: 'website' });
    upsertMeta('meta[property="og:locale"]', { property: 'og:locale', content: OG_LOCALE });
    upsertMeta('meta[property="og:site_name"]', { property: 'og:site_name', content: BRAND_NAME });
    upsertMeta('meta[property="og:title"]', {
      property: 'og:title',
      content: ogTitle || title,
    });
    upsertMeta('meta[property="og:description"]', {
      property: 'og:description',
      content: ogDescription || description,
    });
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl });
    upsertMeta('meta[property="og:image"]', { property: 'og:image', content: ogImageUrl });
    upsertMeta('meta[property="og:image:alt"]', {
      property: 'og:image:alt',
      content: OG_HOME_IMAGE_ALT,
    });
    upsertMeta('meta[name="twitter:card"]', {
      name: 'twitter:card',
      content: 'summary_large_image',
    });

    const jsonLdId = 'deployfin-jsonld';
    const existingScript = document.getElementById(jsonLdId);
    if (includeJsonLd && !noindex) {
      const script = existingScript || document.createElement('script');
      script.id = jsonLdId;
      script.setAttribute('type', 'application/ld+json');
      script.textContent = JSON.stringify(buildVerifiedJsonLd(SITE_URL));
      if (!existingScript) document.head.appendChild(script);
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, canonicalPath, ogTitle, ogDescription, noindex, includeJsonLd]);
}
