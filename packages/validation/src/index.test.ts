import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyticsEventSchema,
  calculateConfigurationEstimate,
  DEFAULT_CONFIGURATOR_PRICING,
  normalizeEmail,
  sanitizeAnalyticsMetadata,
  waitlistSubmissionSchema,
} from './index.js';

test('calculateConfigurationEstimate matches specification example exactly', () => {
  const estimate = calculateConfigurationEstimate(
    {
      cpu: 4,
      ram: 8,
      storage: 100,
      gpu: 'none',
      backup: true,
      transfer_tb: 2,
    },
    DEFAULT_CONFIGURATOR_PRICING,
  );

  assert.equal(estimate.compute_monthly_gbp, 19.99);
  assert.equal(estimate.backup_monthly_gbp, 5.0);
  assert.equal(estimate.transfer_monthly_gbp, 0);
  assert.equal(estimate.estimated_monthly_gbp, 24.99);
  assert.equal(estimate.estimated_hourly_gbp, null);
  assert.equal(estimate.gpu_estimated_monthly_gbp, null);
});

test('calculateConfigurationEstimate matches standard VPS tiers', () => {
  assert.equal(
    calculateConfigurationEstimate({ cpu: 2, ram: 4, storage: 50, gpu: 'none', backup: false, transfer_tb: 2 })
      .estimated_monthly_gbp,
    9.99,
  );
  assert.equal(
    calculateConfigurationEstimate({ cpu: 4, ram: 8, storage: 100, gpu: 'none', backup: false, transfer_tb: 2 })
      .estimated_monthly_gbp,
    19.99,
  );
  assert.equal(
    calculateConfigurationEstimate({ cpu: 8, ram: 16, storage: 200, gpu: 'none', backup: false, transfer_tb: 2 })
      .estimated_monthly_gbp,
    39.99,
  );
  assert.equal(
    calculateConfigurationEstimate({ cpu: 16, ram: 32, storage: 400, gpu: 'none', backup: false, transfer_tb: 2 })
      .estimated_monthly_gbp,
    79.99,
  );
});

test('calculateConfigurationEstimate keeps hourly GPU separate unless hours are explicit', () => {
  const withoutHours = calculateConfigurationEstimate({
    cpu: 4,
    ram: 8,
    storage: 100,
    gpu: 'l4',
    backup: false,
    transfer_tb: 2,
  });
  assert.equal(withoutHours.estimated_monthly_gbp, 19.99);
  assert.equal(withoutHours.estimated_hourly_gbp, 0.59);
  assert.equal(withoutHours.gpu_estimated_monthly_gbp, null);

  const withHours = calculateConfigurationEstimate({
    cpu: 4,
    ram: 8,
    storage: 100,
    gpu: 'l4',
    gpu_hours_per_month: 100,
    backup: false,
    transfer_tb: 2,
  });
  assert.equal(withHours.estimated_monthly_gbp, 19.99);
  assert.equal(withHours.gpu_estimated_monthly_gbp, 59);
});

test('analyticsEventSchema enforces strict event allowlist and rejects PII', () => {
  const valid = analyticsEventSchema.safeParse({
    event_name: 'plan_selected',
    path: '/pricing',
    product_slug: 'cloud-vps',
    plan_slug: 'developer',
    metadata: { billing_view: 'monthly' },
  });
  assert.equal(valid.success, true);

  const unknownEvent = analyticsEventSchema.safeParse({
    event_name: 'arbitrary_click',
    path: '/',
  });
  assert.equal(unknownEvent.success, false);

  const piiKey = analyticsEventSchema.safeParse({
    event_name: 'waitlist_completed',
    path: '/waitlist',
    metadata: { email: 'user@example.co.uk' },
  });
  assert.equal(piiKey.success, false);

  const piiValue = analyticsEventSchema.safeParse({
    event_name: 'waitlist_completed',
    path: '/waitlist',
    metadata: { note: 'contact user@example.co.uk' },
  });
  assert.equal(piiValue.success, false);

  const clean = sanitizeAnalyticsMetadata({
    email: 'nope@example.com',
    region: 'London',
    ip: '10.0.0.1',
    vcpu: 4,
  });
  assert.deepEqual(clean, { region: 'London', vcpu: 4 });
});

test('waitlistSubmissionSchema requires privacy consent and rejects honeypot spam', () => {
  assert.equal(normalizeEmail('  Dev@Example.CO.UK  '), 'dev@example.co.uk');

  const ok = waitlistSubmissionSchema.safeParse({
    email: 'dev@example.co.uk',
    purchase_intent: 'within_30_days',
    privacy_consent: true,
    marketing_consent: false,
  });
  assert.equal(ok.success, true);

  const missingConsent = waitlistSubmissionSchema.safeParse({
    email: 'dev@example.co.uk',
    purchase_intent: 'immediately',
    privacy_consent: false,
  });
  assert.equal(missingConsent.success, false);

  const spam = waitlistSubmissionSchema.safeParse({
    email: 'bot@spam.example',
    purchase_intent: 'just_exploring',
    privacy_consent: true,
    website_url: 'https://spam.example',
  });
  assert.equal(spam.success, false);
});
