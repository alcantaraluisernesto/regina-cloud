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
      '/auth',
      '/dashboard',
      '/admin/integrations',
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

    await runStep('OPS-01 V2 Simulation E2E: register -> verify -> AI proposal -> quote -> order -> signed payment -> active server', async () => {
      const v2Email = `v2-e2e-${Date.now()}@example.co.uk`;
      const regRes = await fetch(`${BASE_URL}/api/v2/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: v2Email, password: 'StrongV2Password123!', name: 'V2 E2E' }),
      });
      assert.equal(regRes.status, 201);
      const regData = await regRes.json();
      const authHeaders = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regData.session_token}`,
      };

      const verRes = await fetch(`${BASE_URL}/api/v2/auth/verify`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ token: regData.simulated_verification_token }),
      });
      assert.equal(verRes.status, 200);

      const sshRes = await fetch(`${BASE_URL}/api/v2/ssh-keys`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'e2e-key',
          public_key:
            'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockPublicKeyPayloadForTestingReginaCloud123456 e2e@regina',
        }),
      });
      assert.equal(sshRes.status, 201);
      const sshKeyId = (await sshRes.json()).ssh_key.id;

      const aiRes = await fetch(`${BASE_URL}/api/v2/assistant/proposals`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ prompt: 'Necesito Spring Boot, PostgreSQL y Docker por menos de £20 al mes.' }),
      });
      assert.equal(aiRes.status, 200);
      const aiData = await aiRes.json();
      assert.equal(aiData.preview_breakdown.total_gbp_minor, 1499);

      const qRes = await fetch(`${BASE_URL}/api/v2/quotes`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          plan_slug: aiData.proposal.plan,
          location: aiData.proposal.location,
          image: aiData.proposal.image,
          templates: aiData.proposal.templates,
          managed_stack: aiData.proposal.managed_stack,
          backup: false,
          include_ipv4: false,
        }),
      });
      assert.equal(qRes.status, 201);
      const quote = (await qRes.json()).quote;

      const ordRes = await fetch(`${BASE_URL}/api/v2/orders`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          quote_id: quote.id,
          ssh_key_id: sshKeyId,
          expected_total_gbp_minor: quote.breakdown.total_gbp_minor,
          expected_quote_version: quote.version,
          accept_terms: true,
        }),
      });
      assert.equal(ordRes.status, 201);
      const orderId = (await ordRes.json()).order.id;

      const chkRes = await fetch(`${BASE_URL}/api/v2/orders/${orderId}/checkout`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(chkRes.status, 200);

      const payRes = await fetch(`${BASE_URL}/api/v2/orders/${orderId}/simulate-payment`, {
        method: 'POST',
        headers: authHeaders,
        body: '{}',
      });
      assert.equal(payRes.status, 200);

      const srvRes = await fetch(`${BASE_URL}/api/v2/servers`, { headers: authHeaders });
      assert.equal(srvRes.status, 200);
      const servers = (await srvRes.json()).servers;
      assert.equal(servers.length, 1);
      assert.equal(servers[0].observed_state, 'active');
      assert.equal(servers[0].is_simulated, true);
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

  await runStep('GET /api/v2/health confirms isolated Postgres V2 DB & Simulation mode', async () => {
    const res = await fetch(`${BASE_URL}/api/v2/health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.status, 'ok');
    assert.equal(data.v2_db_ok, true);
    assert.equal(data.runtime_mode, 'simulation');
  });

  await runStep('GET /api/v2/catalog returns simulated V2 plans & pilot templates', async () => {
    const res = await fetch(`${BASE_URL}/api/v2/catalog`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.is_simulation, true);
    assert.ok(data.plans.length >= 4);
  });

  await runStep('GET /api/v2/servers rejects unauthenticated access (401)', async () => {
    const res = await fetch(`${BASE_URL}/api/v2/servers`);
    assert.equal(res.status, 401);
  });

  if (CMS_URL) {
    await runStep(`Directus CMS regression check (${CMS_URL}/server/health)`, async () => {
      const res = await fetch(`${CMS_URL}/server/health`);
      assert.ok([200, 403].includes(res.status), `Unexpected CMS status ${res.status}`);
    });
  }

  console.log(`\nCompleted E2E suite: ${passed} checks passed.`);
}

main();
