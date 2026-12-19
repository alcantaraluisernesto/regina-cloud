import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateV2QuoteBreakdown,
  DEFAULT_V2_CATALOG_PLANS,
  formatGbpMinor,
  v2OrderCreateSchema,
  validateServerPassword,
  validateSshPublicKey,
} from './index.js';

test('PRE-02: Developer £19.99 + £5.00 backup equals £24.99 (2499 pence)', () => {
  const devPlan = DEFAULT_V2_CATALOG_PLANS.find((p) => p.slug === 'developer')!;
  const breakdown = calculateV2QuoteBreakdown({
    plan: devPlan,
    location: 'nbg1',
    image: 'ubuntu-24.04',
    templates: ['docker'],
    managed_stack: false,
    backup: true,
    include_ipv4: false,
    tax_bps: 0,
    eur_to_gbp_bps: 8500,
    fx_rate_version: '2026-12-v2',
    min_margin_gbp_minor: 200,
  });

  assert.equal(breakdown.total_gbp_minor, 2499);
  assert.equal(formatGbpMinor(breakdown.total_gbp_minor), '£24.99');
  assert.equal(breakdown.below_min_margin, false);
});

test('PRE-04 & PRE-05: FX, VAT, IPv4 rounding and minimum margin guardrail', () => {
  const starter = DEFAULT_V2_CATALOG_PLANS.find((p) => p.slug === 'starter')!;
  const withVat = calculateV2QuoteBreakdown({
    plan: starter,
    location: 'nbg1',
    image: 'ubuntu-24.04',
    templates: ['docker', 'postgresql', 'java'],
    managed_stack: true,
    backup: false,
    include_ipv4: true,
    tax_bps: 2000, // 20% UK VAT
    eur_to_gbp_bps: 8500,
    fx_rate_version: '2026-12-v2',
    min_margin_gbp_minor: 200,
  });

  // 999 + 500 + 50 = 1549 subtotal; 20% VAT = 310 (half-up); total = 1859
  assert.equal(withVat.subtotal_gbp_minor, 1549);
  assert.equal(withVat.tax_gbp_minor, 310);
  assert.equal(withVat.total_gbp_minor, 1859);
  assert.equal(withVat.net_revenue_gbp_minor, 1549);

  const lowMargin = calculateV2QuoteBreakdown({
    plan: starter,
    location: 'nbg1',
    image: 'ubuntu-24.04',
    templates: [],
    managed_stack: false,
    backup: false,
    include_ipv4: false,
    tax_bps: 0,
    eur_to_gbp_bps: 8500,
    fx_rate_version: '2026-12-v2',
    min_margin_gbp_minor: 950,
  });
  assert.equal(lowMargin.below_min_margin, true);
});

test('PRE-06: Hourly GPU quoted per hour when hours absent, £5.90 separate estimate for 10 hours', () => {
  const starter = DEFAULT_V2_CATALOG_PLANS.find((p) => p.slug === 'starter')!;
  const noHours = calculateV2QuoteBreakdown({
    plan: starter,
    location: 'nbg1',
    image: 'ubuntu-24.04',
    templates: [],
    tax_bps: 0,
    eur_to_gbp_bps: 8500,
    fx_rate_version: '2026-12-v2',
    min_margin_gbp_minor: 100,
    gpu_hourly_gbp_minor: 59,
    gpu_hours_estimate: null,
  });
  assert.equal(noHours.gpu_hourly_gbp_minor, 59);
  assert.equal(noHours.gpu_estimated_monthly_gbp_minor, null);
  assert.equal(noHours.total_gbp_minor, 999);

  const tenHours = calculateV2QuoteBreakdown({
    plan: starter,
    location: 'nbg1',
    image: 'ubuntu-24.04',
    templates: [],
    tax_bps: 0,
    eur_to_gbp_bps: 8500,
    fx_rate_version: '2026-12-v2',
    min_margin_gbp_minor: 100,
    gpu_hourly_gbp_minor: 59,
    gpu_hours_estimate: 10,
  });
  assert.equal(tenHours.gpu_estimated_monthly_gbp_minor, 590);
  assert.equal(formatGbpMinor(tenHours.gpu_estimated_monthly_gbp_minor!), '£5.90');
});

test('VPS-08: Rejects private keys and malformed keys; accepts valid ed25519 public key', () => {
  const priv = validateSshPublicKey(
    '-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjE=\n-----END OPENSSH PRIVATE KEY-----',
  );
  assert.equal(priv.ok, false);
  if (!priv.ok) assert.equal(priv.code, 'PRIVATE_KEY_REJECTED');

  const malformed = validateSshPublicKey('ssh-ed25519 not-valid!!!');
  assert.equal(malformed.ok, false);

  const valid = validateSshPublicKey(
    'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIMockPublicKeyPayloadForTestingReginaCloud123456 dev@regina',
  );
  assert.equal(valid.ok, true);
});

test('V2.1 QA-11 & orders schema: enforces strong server passwords and strict access_method credential rules', () => {
  assert.equal(validateServerPassword('short1!A').ok, false);
  assert.equal(validateServerPassword('alllowercase12345!').ok, false);
  assert.equal(validateServerPassword('NoSymbolsHere12345').ok, false);
  assert.equal(validateServerPassword('DeployfinStrong123!').ok, false);
  assert.equal(validateServerPassword('Has Space Inside 1!A').ok, false);
  assert.equal(validateServerPassword('Tr7#kM9!vQ2$xL8pZ4').ok, true);

  const qId = '11111111-1111-4111-8111-111111111111';
  const kId = '22222222-2222-4222-8222-222222222222';

  assert.equal(
    v2OrderCreateSchema.safeParse({
      quote_id: qId,
      access_method: 'password',
      password_mode: 'generate',
      expected_total_gbp_minor: 1499,
      expected_quote_version: 1,
      accept_terms: true,
    }).success,
    true,
  );

  assert.equal(
    v2OrderCreateSchema.safeParse({
      quote_id: qId,
      access_method: 'password',
      ssh_key_id: kId,
      password_mode: 'generate',
      expected_total_gbp_minor: 1499,
      expected_quote_version: 1,
      accept_terms: true,
    }).success,
    false,
  );

  assert.equal(
    v2OrderCreateSchema.safeParse({
      quote_id: qId,
      access_method: 'ssh_key',
      expected_total_gbp_minor: 1499,
      expected_quote_version: 1,
      accept_terms: true,
    }).success,
    false,
  );

  assert.equal(
    v2OrderCreateSchema.safeParse({
      quote_id: qId,
      access_method: 'ssh_key',
      ssh_key_id: kId,
      server_password: 'Tr7#kM9!vQ2$xL8pZ4',
      expected_total_gbp_minor: 1499,
      expected_quote_version: 1,
      accept_terms: true,
    }).success,
    false,
  );
});
