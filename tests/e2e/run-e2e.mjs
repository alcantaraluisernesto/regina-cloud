#!/usr/bin/env node
/**
 * End-to-End Verification Suite for Regina Cloud.
 * Works against local Compose (http://127.0.0.1:18088) or live HTTPS (https://regina.167-233-144-148.sslip.io).
 *
 * Set ALLOW_WRITE_TESTS=true to also test POST /waitlist, /configurations, /feedback, and /events.
 * Set ADMIN_API_TOKEN=... to also verify authenticated GET /api/v1/admin/metrics.
 */

import assert from 'node:assert/strict';

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:18088').replace(/\/+$/, '');
const CMS_URL = (process.env.CMS_URL || '').replace(/\/+$/, '');
const ADMIN_API_TOKEN = process.env.ADMIN_API_TOKEN || '';
const ALLOW_WRITE_TESTS = process.env.ALLOW_WRITE_TESTS === 'true';

let passed = 0;
async function runStep(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log(`Running Regina Cloud E2E suite against ${BASE_URL} (writes=${ALLOW_WRITE_TESTS})\n`);

  await runStep('GET /health returns legacy-compatible 200 ok', async () => {
    const res = await fetch(`${BASE_URL}/health`);
    assert.equal(res.status, 200);
    assert.equal((await res.text()).trim(), 'ok');
  });

  await runStep('GET /api/v1/health returns structured ok JSON', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.ok(['directus', 'sqlite'].includes(data.storage));
  });

  await runStep('GET / serves HTML with security headers and en-GB locale', async () => {
    const res = await fetch(`${BASE_URL}/`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const html = await res.text();
    assert.match(html, /<html lang="en-GB"/i);
    assert.match(html, /Regina Cloud/i);
  });

  await runStep('SPA routes and SEO files return 200', async () => {
    const paths = [
      '/products',
      '/products/cloud-vps',
      '/products/dedicated-servers',
      '/products/gpu-cloud',
      '/products/android-build-cloud',
      '/products/private-cloud',
      '/pricing',
      '/infrastructure',
      '/about',
      '/waitlist',
      '/privacy',
      '/robots.txt',
      '/sitemap.xml',
    ];
    for (const p of paths) {
      const res = await fetch(`${BASE_URL}${p}`);
      assert.equal(res.status, 200, `Expected 200 for ${p}, got ${res.status}`);
    }
  });

  await runStep('GET /api/v1/products returns 5 GBP services', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/products`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.currency, 'GBP');
    assert.equal(data.products.length, 5);
  });

  await runStep('GET /api/v1/plans?product=cloud-vps returns all 5 VPS tiers', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/plans?product=cloud-vps`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.plans.length, 5);
    assert.ok(data.configurator_pricing);
  });

  await runStep('GET /api/v1/openapi.json serves OpenAPI 3.1 document', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/openapi.json`);
    assert.equal(res.status, 200);
    const doc = await res.json();
    assert.equal(doc.openapi, '3.1.0');
  });

  await runStep('GET /api/v1/admin/metrics rejects unauthenticated callers (401)', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/admin/metrics`);
    assert.equal(res.status, 401);
  });

  await runStep('POST /api/v1/events rejects personal data in attributes (400)', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_name: 'page_view',
        path: '/',
        metadata: { email: 'should-fail@example.co.uk' },
      }),
    });
    assert.equal(res.status, 400);
  });

  await runStep('POST /api/v1/waitlist rejects honeypot spam (400)', async () => {
    const res = await fetch(`${BASE_URL}/api/v1/waitlist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'bot@spam.example',
        purchase_intent: 'just_exploring',
        privacy_consent: true,
        website_url: 'https://bot.example',
      }),
    });
    assert.equal(res.status, 400);
  });

  if (ALLOW_WRITE_TESTS) {
    let savedConfigId = '';
    const testEmail = `e2e-${Date.now()}@example.co.uk`;

    await runStep('POST /api/v1/configurations recalculates £24.99 authoritatively on server', async () => {
      const res = await fetch(`${BASE_URL}/api/v1/configurations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_slug: 'cloud-vps',
          cpu: 4,
          ram: 8,
          storage: 100,
          gpu: 'none',
          region: 'London',
          os: 'Ubuntu',
          backup: true,
          transfer_tb: 2,
          estimated_monthly_gbp: 1.0,
        }),
      });
      assert.equal(res.status, 201);
      const data = await res.json();
      assert.equal(data.configuration.estimated_monthly_gbp, 24.99);
      savedConfigId = data.configuration.id;
    });

    await runStep('POST /api/v1/waitlist creates lead then deduplicates second submission', async () => {
      const res1 = await fetch(`${BASE_URL}/api/v1/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail,
          name: 'E2E Tester',
          product_slug: 'cloud-vps',
          plan_slug: 'developer',
          preferred_region: 'London',
          purchase_intent: 'immediately',
          configuration_id: savedConfigId,
          feedback_message: 'Testing end-to-end persistence.',
          privacy_consent: true,
          marketing_consent: false,
        }),
      });
      assert.equal(res1.status, 201);
      const d1 = await res1.json();
      assert.equal(d1.deduplicated, false);

      const res2 = await fetch(`${BASE_URL}/api/v1/waitlist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: testEmail.toUpperCase(),
          purchase_intent: 'within_30_days',
          privacy_consent: true,
          marketing_consent: false,
        }),
      });
      assert.equal(res2.status, 200);
      const d2 = await res2.json();
      assert.equal(d2.deduplicated, true);
      assert.equal(d2.lead_id, d1.lead_id);
    });

    await runStep('POST /api/v1/events accepts valid allowlisted PII-free event (202)', async () => {
      const res = await fetch(`${BASE_URL}/api/v1/events`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_name: 'page_view',
          visitor_id: 'e2e-anon-visitor-1234',
          path: '/',
        }),
      });
      assert.equal(res.status, 202);
    });
  }

  if (ADMIN_API_TOKEN) {
    await runStep('GET /api/v1/admin/metrics returns real data with valid bearer token', async () => {
      const res = await fetch(`${BASE_URL}/api/v1/admin/metrics`, {
        headers: { Authorization: `Bearer ${ADMIN_API_TOKEN}` },
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.summary.collected_revenue_gbp, 0);
      assert.ok(data.legacy_sqlite_votes);
    });
  }

  if (CMS_URL) {
    await runStep(`Directus CMS regression check (${CMS_URL}/server/health)`, async () => {
      const res = await fetch(`${CMS_URL}/server/health`);
      assert.ok([200, 403].includes(res.status), `Unexpected CMS status ${res.status}`);
    });
  }

  console.log(`\nCompleted E2E suite: ${passed} checks passed.`);
}

main();
