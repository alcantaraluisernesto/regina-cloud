import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(__dirname, '..');
const distDir = path.join(webDir, 'dist');
const ssrEntryPath = path.join(webDir, 'dist-ssr', 'entry-server.js');

const siteUrl = (process.env.VITE_SITE_URL || 'https://preview.167-233-144-148.sslip.io').replace(
  /\/+$/,
  '',
);
const preprodNoindex = String(process.env.VITE_PREPROD_NOINDEX || '').toLowerCase() === 'true';

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function injectHeadMetadata(template, meta, brand) {
  const normalizedPath = meta.path === '/' ? '/' : meta.path.replace(/\/+$/, '');
  const canonicalUrl = `${siteUrl}${normalizedPath}`;
  const ogImageUrl = `${siteUrl}${brand.OG_HOME_IMAGE_PATH}`;
  const isNoindex = Boolean(meta.noindex) || preprodNoindex;
  const robotsValue = isNoindex ? 'noindex, nofollow' : 'index, follow';
  const ogTitle = meta.ogTitle || meta.title;
  const ogDescription = meta.ogDescription || meta.description;

  let html = template;

  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(meta.title)}</title>`);
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
  );
  html = html.replace(
    /<meta\s+name="robots"[\s\S]*?\/>/,
    `<meta name="robots" content="${robotsValue}" />`,
  );

  if (meta.noindex) {
    html = html.replace(/\s*<link\s+rel="canonical"[\s\S]*?\/>/, '');
  } else {
    html = html.replace(
      /<link\s+rel="canonical"[\s\S]*?\/>/,
      `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    );
  }

  html = html.replace(
    /<meta\s+property="og:site_name"[\s\S]*?\/>/,
    `<meta property="og:site_name" content="${escapeHtml(brand.BRAND_NAME)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:title"[\s\S]*?\/>/,
    `<meta property="og:title" content="${escapeHtml(ogTitle)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:description"[\s\S]*?\/>/,
    `<meta property="og:description" content="${escapeHtml(ogDescription)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:url"[\s\S]*?\/>/,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:image"[\s\S]*?\/>/,
    `<meta property="og:image" content="${escapeHtml(ogImageUrl)}" />`,
  );
  html = html.replace(
    /<meta\s+property="og:image:alt"[\s\S]*?\/>/,
    `<meta property="og:image:alt" content="${escapeHtml(brand.OG_HOME_IMAGE_ALT)}" />`,
  );

  const extraHead =
    meta.includeJsonLd && !meta.noindex
      ? `<script id="deployfin-jsonld" type="application/ld+json">${JSON.stringify(brand.buildVerifiedJsonLd(siteUrl))}</script>`
      : '';
  html = html.replace('<!--HEAD_EXTRA-->', extraHead);

  return html;
}

async function run() {
  const template = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
  const ssrModule = await import(pathToFileURL(ssrEntryPath).href);

  const routesToRender = [
    ...ssrModule.PUBLIC_CANONICAL_ROUTES,
    ...ssrModule.PRIVATE_ROUTES_META,
    ssrModule.NOT_FOUND_META,
  ];

  for (const routeMeta of routesToRender) {
    const appHtml = ssrModule.renderRoute(routeMeta.path);
    const withHead = injectHeadMetadata(template, routeMeta, ssrModule);
    const fullHtml = withHead.replace('<!--APP_HTML-->', appHtml);

    if (routeMeta.path === '/') {
      await fs.writeFile(path.join(distDir, 'index.html'), fullHtml, 'utf8');
    } else if (routeMeta.path === '/404') {
      await fs.writeFile(path.join(distDir, '404.html'), fullHtml, 'utf8');
    } else {
      const targetDir = path.join(distDir, routeMeta.path.replace(/^\/+/, ''));
      await fs.mkdir(targetDir, { recursive: true });
      await fs.writeFile(path.join(targetDir, 'index.html'), fullHtml, 'utf8');
    }
  }

  // Write canonical-only sitemap.xml (200 public routes only; excludes auth/dashboard/admin/api)
  const sitemapUrls = ssrModule.PUBLIC_CANONICAL_ROUTES.map((r) => {
    const loc = r.path === '/' ? `${siteUrl}/` : `${siteUrl}${r.path}`;
    return `  <url><loc>${escapeHtml(loc)}</loc></url>`;
  }).join('\n');
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls}\n</urlset>\n`;
  await fs.writeFile(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');

  // Write robots.txt allowing crawlers to read noindex on private/preprod routes while disallowing /api/
  const robotsTxt = `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
  await fs.writeFile(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

  // Clean temporary SSR bundle
  await fs.rm(path.join(webDir, 'dist-ssr'), { recursive: true, force: true });

  console.log(
    `[prerender] Generated ${routesToRender.length} static HTML routes (siteUrl=${siteUrl}, preprodNoindex=${preprodNoindex})`,
  );
}

run().catch((err) => {
  console.error('[prerender] Failed:', err);
  process.exit(1);
});
