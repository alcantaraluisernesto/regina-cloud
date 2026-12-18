import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

const TEST_ADMIN_TOKEN = 'test-admin-token-0123456789abcdef';

function createTempPaths() {
  const dir = mkdtempSync(join(tmpdir(), 'regina-api-test-'));
  const dbPath = join(dir, 'regina-cloud.db');
  const legacyDbPath = join(dir, 'legacy-regina.db');

  // Seed legacy SQLite database matching live /opt/regina-preview/data/regina.db
  const legacyDb = new DatabaseSync(legacyDbPath);
  legacyDb.exec(
    'CREATE TABLE votes(plan TEXT, timing TEXT, total INTEGER, PRIMARY KEY(plan, timing))',
  );
  legacyDb.prepare('INSERT INTO votes VALUES (?, ?, ?)').run('Developer', 'now', 1);
  legacyDb.prepare('INSERT INTO votes VALUES (?, ?, ?)').run('Starter', 'now', 1);
  legacyDb.close();

  return { dir, dbPath, legacyDbPath };
}

test('Regina Cloud API end-to-end persistence, deduplication, security, and metrics', async () => {
  const { dir, dbPath, legacyDbPath } = createTempPaths();

  try {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      STORAGE_DRIVER: 'sqlite',
      SQLITE_DB_PATH: dbPath,
      LEGACY_VOTES_DB_PATH: legacyDbPath,
      ADMIN_API_TOKEN: TEST_ADMIN_TOKEN,
      ANALYTICS_SALT: 'test-analytics-salt-0123456789abcdef',
    });

    const { app } = await buildApp({ config });

    // 1. Root /health preserves legacy "ok" contract + /api/v1/health returns JSON
    const legacyHealth = await app.inject({ method: 'GET', url: '/health' });
    assert.equal(legacyHealth.statusCode, 200);
    assert.equal(legacyHealth.body, 'ok');

    const v1Health = await app.inject({ method: 'GET', url: '/api/v1/health' });
    assert.equal(v1Health.statusCode, 200);
    assert.equal(v1Health.json().status, 'ok');

    // 2. Catalogue & plans
    const productsRes = await app.inject({ method: 'GET', url: '/api/v1/products' });
    assert.equal(productsRes.statusCode, 200);
    assert.equal(productsRes.json().products.length, 5);

    const plansRes = await app.inject({ method: 'GET', url: '/api/v1/plans?product=cloud-vps' });
    assert.equal(plansRes.statusCode, 200);
    assert.equal(plansRes.json().plans.length, 5);

    // 3. Server-side configuration price recalculation (ignores client-tampered values)
    const configRes = await app.inject({
      method: 'POST',
      url: '/api/v1/configurations',
      payload: {
        product_slug: 'cloud-vps',
        cpu: 4,
        ram: 8,
        storage: 100,
        gpu: 'none',
        region: 'London',
        os: 'Ubuntu',
        backup: true,
        transfer_tb: 2,
        estimated_monthly_gbp: 0.01,
      },
    });
    assert.equal(configRes.statusCode, 201);
    const savedConfig = configRes.json();
    assert.equal(savedConfig.configuration.estimated_monthly_gbp, 24.99);

    // 4. Waitlist creation + deduplication on same email (case-insensitive)
    const leadRes1 = await app.inject({
      method: 'POST',
      url: '/api/v1/waitlist',
      payload: {
        email: 'Alice@Example.CO.UK',
        name: 'Alice',
        company: 'Acme Ltd',
        product_slug: 'cloud-vps',
        plan_slug: 'developer',
        current_provider: 'AWS',
        monthly_spend_gbp: 180,
        preferred_region: 'London',
        purchase_intent: 'immediately',
        feedback_message: 'Unpredictable egress fees on our staging environments.',
        configuration_id: savedConfig.configuration.id,
        privacy_consent: true,
        marketing_consent: false,
      },
    });
    assert.equal(leadRes1.statusCode, 201);
    assert.equal(leadRes1.json().deduplicated, false);

    const leadRes2 = await app.inject({
      method: 'POST',
      url: '/api/v1/waitlist',
      payload: {
        email: '  alice@example.co.uk ',
        purchase_intent: 'within_30_days',
        privacy_consent: true,
        marketing_consent: true,
      },
    });
    assert.equal(leadRes2.statusCode, 200);
    assert.equal(leadRes2.json().deduplicated, true);
    assert.equal(leadRes2.json().lead_id, leadRes1.json().lead_id);

    // 5. Honeypot anti-spam rejects bots
    const spamRes = await app.inject({
      method: 'POST',
      url: '/api/v1/waitlist',
      payload: {
        email: 'bot@spam.example',
        purchase_intent: 'just_exploring',
        privacy_consent: true,
        website_url: 'http://spam.example',
      },
    });
    assert.equal(spamRes.statusCode, 400);

    // 6. Analytics events allowlist & PII rejection
    const okEv1 = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      payload: {
        event_name: 'page_view',
        visitor_id: 'anon-visitor-0001',
        path: '/',
      },
    });
    assert.equal(okEv1.statusCode, 202);

    const okEv2 = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      payload: {
        event_name: 'waitlist_completed',
        visitor_id: 'anon-visitor-0001',
        path: '/waitlist',
        product_slug: 'cloud-vps',
      },
    });
    assert.equal(okEv2.statusCode, 202);

    const piiEvent = await app.inject({
      method: 'POST',
      url: '/api/v1/events',
      payload: {
        event_name: 'page_view',
        path: '/',
        metadata: { email: 'leak@example.com' },
      },
    });
    assert.equal(piiEvent.statusCode, 400);

    // 7. Standalone feedback endpoint
    const fbRes = await app.inject({
      method: 'POST',
      url: '/api/v1/feedback',
      payload: {
        product_slug: 'android-build-cloud',
        message: 'Gradle builds take 14 minutes on CI runners.',
        current_provider: 'GitHub Actions',
      },
    });
    assert.equal(fbRes.statusCode, 201);

    // 8. Admin metrics endpoint rejects unauthenticated requests & returns real data when authorized
    const unauthMetrics = await app.inject({ method: 'GET', url: '/api/v1/admin/metrics' });
    assert.equal(unauthMetrics.statusCode, 401);

    const authMetrics = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/metrics',
      headers: { Authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
    });
    assert.equal(authMetrics.statusCode, 200);
    const metrics = authMetrics.json();
    assert.equal(metrics.summary.unique_leads, 1);
    assert.equal(metrics.summary.unique_visitors, 1);
    assert.equal(metrics.summary.conversion_rate_percent, 100);
    assert.equal(metrics.summary.projected_potential_mrr_gbp, 24.99);
    assert.equal(metrics.summary.collected_revenue_gbp, 0);
    assert.equal(metrics.legacy_sqlite_votes.total_votes, 2);
    assert.equal(metrics.legacy_sqlite_votes.rows.length, 2);

    // 9. OpenAPI document generation
    const openapiRes = await app.inject({ method: 'GET', url: '/api/v1/openapi.json' });
    assert.equal(openapiRes.statusCode, 200);
    assert.equal(openapiRes.json().openapi, '3.1.0');

    // 10. Simulate container restart — close app & reopen on the exact same SQLite file
    await app.close();

    const { app: restartedApp } = await buildApp({ config });
    const afterRestart = await restartedApp.inject({
      method: 'GET',
      url: '/api/v1/admin/metrics',
      headers: { Authorization: `Bearer ${TEST_ADMIN_TOKEN}` },
    });
    assert.equal(afterRestart.statusCode, 200);
    assert.equal(afterRestart.json().summary.unique_leads, 1);
    assert.equal(afterRestart.json().summary.configurations_saved, 1);
    assert.equal(afterRestart.json().legacy_sqlite_votes.total_votes, 2);
    await restartedApp.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
