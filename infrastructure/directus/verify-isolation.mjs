#!/usr/bin/env node
/**
 * Verifies strict Directus tenant isolation between Regina Cloud and existing SceneRush CMS.
 * Exits non-zero if any isolation boundary fails.
 */

import assert from 'node:assert/strict';

const DIRECTUS_URL = (process.env.DIRECTUS_URL || 'http://127.0.0.1:8055').replace(/\/+$/, '');
const SERVICE_TOKEN = process.env.DIRECTUS_STATIC_TOKEN || '';

if (!SERVICE_TOKEN) {
  console.error('DIRECTUS_STATIC_TOKEN is required to run isolation verification.');
  process.exit(1);
}

async function check(label, path, headers, expectedStatus) {
  const res = await fetch(`${DIRECTUS_URL}${path}`, { headers });
  const actual = res.status;
  const ok = Array.isArray(expectedStatus) ? expectedStatus.includes(actual) : actual === expectedStatus;
  console.log(`${ok ? 'PASS' : 'FAIL'} [${actual}] ${label} (${path})`);
  assert.equal(ok, true, `Expected ${expectedStatus} for ${label}, got ${actual}`);
}

async function main() {
  const auth = { Authorization: `Bearer ${SERVICE_TOKEN}` };

  // Allowed: Regina service token CAN read regina_* collections
  await check('Regina token reads regina_products', '/items/regina_products?limit=1', auth, 200);
  await check('Regina token reads regina_plans', '/items/regina_plans?limit=1', auth, 200);
  await check('Regina token reads regina_settings', '/items/regina_settings/1', auth, 200);
  await check('Regina token reads regina_legacy_votes', '/items/regina_legacy_votes?limit=5', auth, 200);

  // Forbidden: Regina service token CANNOT read any SceneRush or system collection
  await check('Regina token blocked from SceneRush series', '/items/series?limit=1', auth, 403);
  await check('Regina token blocked from SceneRush episodes', '/items/episodes?limit=1', auth, 403);
  await check('Regina token blocked from SceneRush pages', '/items/pages?limit=1', auth, 403);
  await check('Regina token blocked from SceneRush film_submissions', '/items/film_submissions?limit=1', auth, 403);
  await check('Regina token blocked from directus_users', '/users?limit=1', auth, 403);

  // Forbidden: Public unauthenticated requests CANNOT read private Regina collections
  await check('Public blocked from regina_leads', '/items/regina_leads?limit=1', {}, [401, 403]);
  await check('Public blocked from regina_configurations', '/items/regina_configurations?limit=1', {}, [401, 403]);
  await check('Public blocked from regina_events', '/items/regina_events?limit=1', {}, [401, 403]);
  await check('Public blocked from regina_feedback', '/items/regina_feedback?limit=1', {}, [401, 403]);

  console.log('\nALL DIRECTUS ISOLATION CHECKS PASSED.');
}

main().catch((err) => {
  console.error('\nISOLATION CHECK FAILED:', err.message);
  process.exit(1);
});
