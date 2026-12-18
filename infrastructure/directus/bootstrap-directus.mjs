#!/usr/bin/env node
/**
 * Idempotent Directus 12 bootstrap for Regina Cloud.
 *
 * Strictly creates ONLY regina_* collections, a dedicated least-privilege role/policy/user
 * scoped exclusively to regina_* collections, initial catalogue/pricing seed data,
 * preserved historical SQLite vote aggregates, and the "Regina Cloud · Validation Insights" dashboard.
 *
 * NEVER touches or modifies any existing SceneRush collections, roles, policies, or dashboards.
 */

import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_EXPERIMENTS,
  DEFAULT_PLANS,
  DEFAULT_PRODUCTS,
  DEFAULT_SETTINGS,
} from '../../packages/validation/dist/defaults.js';

const DIRECTUS_URL = (process.env.DIRECTUS_URL || 'http://127.0.0.1:8055').replace(/\/+$/, '');
const ADMIN_EMAIL = process.env.DIRECTUS_ADMIN_EMAIL || '';
const ADMIN_PASSWORD = process.env.DIRECTUS_ADMIN_PASSWORD || '';
const ADMIN_TOKEN = process.env.DIRECTUS_ADMIN_TOKEN || '';
const SERVICE_TOKEN = process.env.REGINA_SERVICE_TOKEN || randomBytes(32).toString('hex');
const LEGACY_SQLITE_PATH = process.env.LEGACY_VOTES_DB_PATH || '';

async function getAdminToken() {
  if (ADMIN_TOKEN) return ADMIN_TOKEN;
  if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error(
      'Provide DIRECTUS_ADMIN_TOKEN or DIRECTUS_ADMIN_EMAIL + DIRECTUS_ADMIN_PASSWORD.',
    );
  }
  const res = await fetch(`${DIRECTUS_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Directus admin login failed (${res.status}): ${await res.text()}`);
  }
  const json = await res.json();
  return json.data.access_token;
}

function makeClient(token) {
  return async function api(path, options = {}) {
    const res = await fetch(`${DIRECTUS_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    return { ok: res.ok, status: res.status, json };
  };
}

async function ensureCollection(api, definition) {
  const { fields = [], ...collectionBody } = definition;
  const check = await api(`/collections/${definition.collection}`);
  if (!check.ok) {
    const pkField = fields.find((f) => f.schema?.is_primary_key);
    const payload = pkField
      ? {
          ...collectionBody,
          fields: [{ ...pkField, meta: pkField.meta || {} }],
        }
      : collectionBody;
    const created = await api('/collections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (!created.ok) {
      throw new Error(
        `Failed creating collection ${definition.collection}: ${created.status} ${JSON.stringify(created.json)}`,
      );
    }
    console.log(`  [+] created collection ${definition.collection}`);
  } else {
    console.log(`  [ok] collection ${definition.collection} exists`);
  }

  for (const fieldDef of fields) {
    if (fieldDef.schema?.is_primary_key) continue;
    const fieldCheck = await api(`/fields/${definition.collection}/${fieldDef.field}`);
    if (fieldCheck.ok) continue;
    const fieldCreated = await api(`/fields/${definition.collection}`, {
      method: 'POST',
      body: JSON.stringify({ ...fieldDef, meta: fieldDef.meta || {} }),
    });
    if (!fieldCreated.ok) {
      throw new Error(
        `Failed creating field ${definition.collection}.${fieldDef.field}: ${fieldCreated.status} ${JSON.stringify(fieldCreated.json)}`,
      );
    }
  }
}

async function ensureRelation(api, relation) {
  const res = await api('/relations', {
    method: 'POST',
    body: JSON.stringify(relation),
  });
  if (res.ok) {
    console.log(`  [+] relation ${relation.collection}.${relation.field} -> ${relation.related_collection}`);
  } else if (res.status === 400 || res.status === 409) {
    console.log(`  [ok] relation ${relation.collection}.${relation.field} already configured`);
  } else {
    console.warn(`  [warn] relation ${relation.collection}.${relation.field}: ${res.status}`);
  }
}

async function ensureSeedItem(api, collection, id, payload) {
  const existing = await api(`/items/${collection}/${encodeURIComponent(String(id))}`);
  if (existing.ok) return;
  const created = await api(`/items/${collection}`, {
    method: 'POST',
    body: JSON.stringify({ id, ...payload }),
  });
  if (!created.ok) {
    throw new Error(
      `Failed seeding ${collection}/${id}: ${created.status} ${JSON.stringify(created.json)}`,
    );
  }
}

const REGINA_COLLECTIONS = [
  {
    collection: 'regina_cloud',
    meta: {
      collection: 'regina_cloud',
      icon: 'cloud',
      note: 'Regina Cloud Commercial Validation collections (isolated from SceneRush)',
      collapse: 'open',
      singleton: false,
    },
    schema: null,
  },
  {
    collection: 'regina_products',
    meta: {
      collection: 'regina_products',
      group: 'regina_cloud',
      icon: 'dns',
      note: 'Proposed Regina Cloud product catalogue',
      display_template: '{{name}} ({{price_display}})',
    },
    schema: { name: 'regina_products' },
    fields: [
      { field: 'id', type: 'string', schema: { is_primary_key: true, max_length: 64 } },
      { field: 'slug', type: 'string', schema: { is_unique: true, is_nullable: false, max_length: 64 } },
      { field: 'name', type: 'string', schema: { is_nullable: false, max_length: 120 } },
      { field: 'tagline', type: 'string', schema: { is_nullable: false, max_length: 255 } },
      { field: 'description', type: 'text', schema: { is_nullable: false } },
      { field: 'starting_price_gbp', type: 'float', schema: { is_nullable: false } },
      { field: 'billing_unit', type: 'string', schema: { is_nullable: false, max_length: 16 } },
      { field: 'price_display', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'target_audience', type: 'string', schema: { is_nullable: false, max_length: 80 } },
      { field: 'category', type: 'string', schema: { is_nullable: false, max_length: 80 } },
      { field: 'features', type: 'json', schema: { is_nullable: false } },
      { field: 'use_cases', type: 'json', schema: { is_nullable: false } },
      { field: 'is_active', type: 'boolean', schema: { default_value: true, is_nullable: false } },
      { field: 'sort_order', type: 'integer', schema: { default_value: 0, is_nullable: false } },
    ],
  },
  {
    collection: 'regina_plans',
    meta: {
      collection: 'regina_plans',
      group: 'regina_cloud',
      icon: 'layers',
      note: 'Proposed GBP pricing tiers editable from CMS',
      display_template: '{{name}} — {{price_label}}',
    },
    schema: { name: 'regina_plans' },
    fields: [
      { field: 'id', type: 'string', schema: { is_primary_key: true, max_length: 64 } },
      { field: 'product_id', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'slug', type: 'string', schema: { is_unique: true, is_nullable: false, max_length: 64 } },
      { field: 'name', type: 'string', schema: { is_nullable: false, max_length: 120 } },
      { field: 'vcpu', type: 'integer', schema: { is_nullable: true } },
      { field: 'ram_gb', type: 'integer', schema: { is_nullable: true } },
      { field: 'storage_gb', type: 'integer', schema: { is_nullable: true } },
      { field: 'transfer_tb', type: 'integer', schema: { is_nullable: true } },
      { field: 'monthly_price_gbp', type: 'float', schema: { is_nullable: true } },
      { field: 'hourly_price_gbp', type: 'float', schema: { is_nullable: true } },
      { field: 'price_label', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'is_custom', type: 'boolean', schema: { default_value: false, is_nullable: false } },
      { field: 'is_highlighted', type: 'boolean', schema: { default_value: false, is_nullable: false } },
      { field: 'is_active', type: 'boolean', schema: { default_value: true, is_nullable: false } },
      { field: 'sort_order', type: 'integer', schema: { default_value: 0, is_nullable: false } },
      { field: 'specs', type: 'json', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_leads',
    meta: {
      collection: 'regina_leads',
      group: 'regina_cloud',
      icon: 'person_add',
      note: 'Deduplicated early-access waitlist contacts with consent audit metadata',
      display_template: '{{email}} ({{purchase_intent}})',
    },
    schema: { name: 'regina_leads' },
    fields: [
      { field: 'id', type: 'uuid', schema: { is_primary_key: true } },
      { field: 'email_normalized', type: 'string', schema: { is_unique: true, is_nullable: false, max_length: 254 } },
      { field: 'email', type: 'string', schema: { is_nullable: false, max_length: 254 } },
      { field: 'name', type: 'string', schema: { is_nullable: true, max_length: 120 } },
      { field: 'company', type: 'string', schema: { is_nullable: true, max_length: 120 } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'plan_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'current_provider', type: 'string', schema: { is_nullable: true, max_length: 80 } },
      { field: 'monthly_spend_gbp', type: 'float', schema: { is_nullable: true } },
      { field: 'preferred_region', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'desired_resources', type: 'text', schema: { is_nullable: true } },
      { field: 'purchase_intent', type: 'string', schema: { is_nullable: false, max_length: 32 } },
      { field: 'privacy_consent_at', type: 'timestamp', schema: { is_nullable: false } },
      { field: 'privacy_purpose', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'privacy_notice_version', type: 'string', schema: { is_nullable: false, max_length: 32 } },
      { field: 'marketing_consent', type: 'boolean', schema: { default_value: false, is_nullable: false } },
      { field: 'marketing_consent_at', type: 'timestamp', schema: { is_nullable: true } },
      { field: 'source_page', type: 'string', schema: { is_nullable: true, max_length: 200 } },
      { field: 'utm_source', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'utm_medium', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'utm_campaign', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'experiment_key', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'experiment_variant', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'submission_count', type: 'integer', schema: { default_value: 1, is_nullable: false } },
      { field: 'created_at', type: 'timestamp', schema: { is_nullable: false } },
      { field: 'updated_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_configurations',
    meta: {
      collection: 'regina_configurations',
      group: 'regina_cloud',
      icon: 'tune',
      note: 'Server-validated resource configurator estimates in GBP',
    },
    schema: { name: 'regina_configurations' },
    fields: [
      { field: 'id', type: 'uuid', schema: { is_primary_key: true } },
      { field: 'lead_id', type: 'uuid', schema: { is_nullable: true } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'cpu', type: 'integer', schema: { is_nullable: false } },
      { field: 'ram', type: 'integer', schema: { is_nullable: false } },
      { field: 'storage', type: 'integer', schema: { is_nullable: false } },
      { field: 'gpu', type: 'string', schema: { default_value: 'none', is_nullable: false, max_length: 32 } },
      { field: 'gpu_hours_per_month', type: 'integer', schema: { is_nullable: true } },
      { field: 'region', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'os', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'backup', type: 'boolean', schema: { default_value: false, is_nullable: false } },
      { field: 'transfer_tb', type: 'integer', schema: { default_value: 2, is_nullable: false } },
      { field: 'estimated_monthly_gbp', type: 'float', schema: { is_nullable: false } },
      { field: 'estimated_hourly_gbp', type: 'float', schema: { is_nullable: true } },
      { field: 'pricing_snapshot', type: 'json', schema: { is_nullable: false } },
      { field: 'session_hash', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'created_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_events',
    meta: {
      collection: 'regina_events',
      group: 'regina_cloud',
      icon: 'analytics',
      note: 'Allowlisted PII-free first-party analytics events',
    },
    schema: { name: 'regina_events' },
    fields: [
      { field: 'id', type: 'uuid', schema: { is_primary_key: true } },
      { field: 'event_name', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'visitor_hash', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'session_id', type: 'string', schema: { is_nullable: true, max_length: 128 } },
      { field: 'path', type: 'string', schema: { is_nullable: false, max_length: 256 } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'plan_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'experiment_key', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'experiment_variant', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'utm_source', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'utm_medium', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'utm_campaign', type: 'string', schema: { is_nullable: true, max_length: 100 } },
      { field: 'referrer_domain', type: 'string', schema: { is_nullable: true, max_length: 120 } },
      { field: 'metadata', type: 'json', schema: { is_nullable: true } },
      { field: 'created_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_feedback',
    meta: {
      collection: 'regina_feedback',
      group: 'regina_cloud',
      icon: 'forum',
      note: 'Qualitative hosting frustrations and user feedback',
    },
    schema: { name: 'regina_feedback' },
    fields: [
      { field: 'id', type: 'uuid', schema: { is_primary_key: true } },
      { field: 'lead_id', type: 'uuid', schema: { is_nullable: true } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'category', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'message', type: 'text', schema: { is_nullable: false } },
      { field: 'current_provider', type: 'string', schema: { is_nullable: true, max_length: 80 } },
      { field: 'created_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_settings',
    meta: {
      collection: 'regina_settings',
      group: 'regina_cloud',
      icon: 'settings',
      note: 'Global Regina Cloud settings and CMS-editable configurator pricing rates',
      singleton: false,
    },
    schema: { name: 'regina_settings' },
    fields: [
      { field: 'id', type: 'integer', schema: { is_primary_key: true } },
      { field: 'site_title', type: 'string', schema: { is_nullable: false, max_length: 120 } },
      { field: 'early_access_banner', type: 'text', schema: { is_nullable: false } },
      { field: 'privacy_notice_version', type: 'string', schema: { is_nullable: false, max_length: 32 } },
      { field: 'data_retention_days', type: 'integer', schema: { is_nullable: false, default_value: 365 } },
      { field: 'configurator_pricing', type: 'json', schema: { is_nullable: false } },
      { field: 'default_experiment_enabled', type: 'boolean', schema: { default_value: false, is_nullable: false } },
      { field: 'updated_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_experiments',
    meta: {
      collection: 'regina_experiments',
      group: 'regina_cloud',
      icon: 'science',
      note: 'P2 A/B experiment variants managed from Directus',
    },
    schema: { name: 'regina_experiments' },
    fields: [
      { field: 'id', type: 'string', schema: { is_primary_key: true, max_length: 64 } },
      { field: 'key', type: 'string', schema: { is_unique: true, is_nullable: false, max_length: 64 } },
      { field: 'name', type: 'string', schema: { is_nullable: false, max_length: 160 } },
      { field: 'product_slug', type: 'string', schema: { is_nullable: true, max_length: 64 } },
      { field: 'status', type: 'string', schema: { default_value: 'draft', is_nullable: false, max_length: 32 } },
      { field: 'variants', type: 'json', schema: { is_nullable: false } },
      { field: 'created_at', type: 'timestamp', schema: { is_nullable: false } },
      { field: 'updated_at', type: 'timestamp', schema: { is_nullable: false } },
    ],
  },
  {
    collection: 'regina_legacy_votes',
    meta: {
      collection: 'regina_legacy_votes',
      group: 'regina_cloud',
      icon: 'history',
      note: 'Aggregated historical votes preserved from /opt/regina-preview SQLite (never converted to individual leads)',
    },
    schema: { name: 'regina_legacy_votes' },
    fields: [
      { field: 'id', type: 'string', schema: { is_primary_key: true, max_length: 64 } },
      { field: 'source', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'plan_name', type: 'string', schema: { is_nullable: false, max_length: 64 } },
      { field: 'timing', type: 'string', schema: { is_nullable: false, max_length: 32 } },
      { field: 'total_votes', type: 'integer', schema: { is_nullable: false } },
      { field: 'imported_at', type: 'timestamp', schema: { is_nullable: false } },
      { field: 'notes', type: 'text', schema: { is_nullable: false } },
    ],
  },
];

async function setupIsolatedRbac(api) {
  console.log('\n[2/4] Configuring isolated least-privilege RBAC for Regina Cloud API...');

  // 1. Role
  const rolesRes = await api('/roles?filter[name][_eq]=Regina%20Cloud%20API%20Service');
  let roleId = rolesRes.json?.data?.[0]?.id;
  if (!roleId) {
    const created = await api('/roles', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Regina Cloud API Service',
        icon: 'cloud',
        description: 'Least-privilege machine role strictly scoped to regina_* collections only.',
      }),
    });
    if (!created.ok) throw new Error(`Failed creating role: ${JSON.stringify(created.json)}`);
    roleId = created.json.data.id;
    console.log('  [+] created role Regina Cloud API Service');
  } else {
    console.log('  [ok] role Regina Cloud API Service exists');
  }

  // 2. Policy (Directus 11/12 RBAC model)
  const policiesRes = await api('/policies?filter[name][_eq]=Regina%20Cloud%20API%20Policy');
  let policyId = policiesRes.json?.data?.[0]?.id;
  if (!policyId) {
    const created = await api('/policies', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Regina Cloud API Policy',
        icon: 'verified_user',
        description: 'Allows read/write ONLY on regina_* collections. Zero access to SceneRush or system tables.',
        admin_access: false,
        app_access: false,
        roles: [{ role: roleId }],
      }),
    });
    if (!created.ok) throw new Error(`Failed creating policy: ${JSON.stringify(created.json)}`);
    policyId = created.json.data.id;
    console.log('  [+] created policy Regina Cloud API Policy');
  } else {
    console.log('  [ok] policy Regina Cloud API Policy exists');
  }

  // Ensure role <-> policy access link exists
  const accessRes = await api(
    `/access?filter[role][_eq]=${encodeURIComponent(roleId)}&filter[policy][_eq]=${encodeURIComponent(policyId)}`,
  );
  if (!accessRes.json?.data?.length) {
    await api('/access', {
      method: 'POST',
      body: JSON.stringify({ role: roleId, policy: policyId }),
    });
  }

  // 3. Strictly scoped permissions ONLY on regina_* collections
  const desiredPermissions = [
    { collection: 'regina_products', action: 'read' },
    { collection: 'regina_plans', action: 'read' },
    { collection: 'regina_settings', action: 'read' },
    { collection: 'regina_experiments', action: 'read' },
    { collection: 'regina_legacy_votes', action: 'read' },
    { collection: 'regina_leads', action: 'read' },
    { collection: 'regina_leads', action: 'create' },
    { collection: 'regina_leads', action: 'update' },
    { collection: 'regina_configurations', action: 'read' },
    { collection: 'regina_configurations', action: 'create' },
    { collection: 'regina_configurations', action: 'update' },
    { collection: 'regina_events', action: 'read' },
    { collection: 'regina_events', action: 'create' },
    { collection: 'regina_feedback', action: 'read' },
    { collection: 'regina_feedback', action: 'create' },
  ];

  const existingPermsRes = await api(
    `/permissions?filter[policy][_eq]=${encodeURIComponent(policyId)}&limit=100`,
  );
  const existingSet = new Set(
    (existingPermsRes.json?.data || []).map((p) => `${p.collection}:${p.action}`),
  );

  for (const perm of desiredPermissions) {
    const key = `${perm.collection}:${perm.action}`;
    if (existingSet.has(key)) continue;
    const res = await api('/permissions', {
      method: 'POST',
      body: JSON.stringify({
        policy: policyId,
        collection: perm.collection,
        action: perm.action,
        fields: ['*'],
      }),
    });
    if (!res.ok) {
      throw new Error(`Failed creating permission ${key}: ${JSON.stringify(res.json)}`);
    }
    console.log(`  [+] permission ${key}`);
  }

  // 4. Service user with static token
  const userEmail = 'regina-api-service@reginacloud.dev';
  const usersRes = await api(`/users?filter[email][_eq]=${encodeURIComponent(userEmail)}`);
  let userId = usersRes.json?.data?.[0]?.id;
  if (!userId) {
    const created = await api('/users', {
      method: 'POST',
      body: JSON.stringify({
        email: userEmail,
        first_name: 'Regina Cloud',
        last_name: 'API Service',
        role: roleId,
        status: 'active',
        token: SERVICE_TOKEN,
      }),
    });
    if (!created.ok) throw new Error(`Failed creating service user: ${JSON.stringify(created.json)}`);
    userId = created.json.data.id;
    console.log(`  [+] created service user ${userEmail}`);
  } else {
    await api(`/users/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify({ role: roleId, status: 'active', token: SERVICE_TOKEN }),
    });
    console.log('  [ok] updated service user token & role');
  }
}

async function setupInsightsDashboard(api) {
  console.log('\n[4/4] Provisioning Directus Insights dashboard (Regina Cloud · Validation Insights)...');
  const dashboardName = 'Regina Cloud · Validation Insights';
  const existingRes = await api(
    `/dashboards?filter[name][_eq]=${encodeURIComponent(dashboardName)}`,
  );
  let dashboardId = existingRes.json?.data?.[0]?.id;

  if (!dashboardId) {
    const created = await api('/dashboards', {
      method: 'POST',
      body: JSON.stringify({
        name: dashboardName,
        icon: 'cloud',
        note: 'Commercial validation KPIs for Regina Cloud (UK & Europe). All GBP figures are demand projections; collected revenue is £0.',
        color: '#6366F1',
      }),
    });
    if (!created.ok) {
      throw new Error(`Failed creating dashboard: ${JSON.stringify(created.json)}`);
    }
    dashboardId = created.json.data.id;
    console.log('  [+] created Insights dashboard');
  } else {
    console.log('  [ok] Insights dashboard exists');
  }

  const panelsRes = await api(`/panels?filter[dashboard][_eq]=${encodeURIComponent(dashboardId)}&limit=100`);
  const existingPanelNames = new Set((panelsRes.json?.data || []).map((p) => p.name));

  const panels = [
    {
      name: 'Unique Early-Access Leads',
      icon: 'person_add',
      color: '#6366F1',
      type: 'metric',
      position_x: 1,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      note: 'Target (30d): 50 deduplicated leads',
      options: { collection: 'regina_leads', field: 'id', function: 'count' },
    },
    {
      name: 'Immediate Purchase Intent',
      icon: 'bolt',
      color: '#10B981',
      type: 'metric',
      position_x: 7,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      note: 'Target (30d): 10 immediate-intent leads',
      options: {
        collection: 'regina_leads',
        field: 'id',
        function: 'count',
        filter: { purchase_intent: { _eq: 'immediately' } },
      },
    },
    {
      name: 'Average Declared Monthly Spend (£)',
      icon: 'payments',
      color: '#22D3EE',
      type: 'metric',
      position_x: 13,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      note: 'Current hosting spend reported by leads (GBP)',
      options: {
        collection: 'regina_leads',
        field: 'monthly_spend_gbp',
        function: 'avg',
        prefix: '£',
        decimals: 2,
      },
    },
    {
      name: 'Projected Monthly Demand (£ · Not Collected)',
      icon: 'trending_up',
      color: '#6366F1',
      type: 'metric',
      position_x: 19,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      note: 'Projected monthly GBP from configurations (collected revenue = £0; excludes hourly GPU)',
      options: {
        collection: 'regina_configurations',
        field: 'estimated_monthly_gbp',
        function: 'sum',
        prefix: '£',
        decimals: 2,
      },
    },
    {
      name: 'Saved Configurations',
      icon: 'tune',
      color: '#22D3EE',
      type: 'metric',
      position_x: 25,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      options: { collection: 'regina_configurations', field: 'id', function: 'count' },
    },
    {
      name: 'Legacy SQLite Votes Preserved',
      icon: 'history',
      color: '#94A3B8',
      type: 'metric',
      position_x: 31,
      position_y: 1,
      width: 6,
      height: 6,
      show_header: true,
      note: 'Historical aggregated preview votes (separate from leads)',
      options: { collection: 'regina_legacy_votes', field: 'total_votes', function: 'sum' },
    },
    {
      name: 'Daily Page Views',
      icon: 'show_chart',
      color: '#22D3EE',
      type: 'time-series',
      position_x: 1,
      position_y: 7,
      width: 18,
      height: 10,
      show_header: true,
      options: {
        collection: 'regina_events',
        dateField: 'created_at',
        valueField: 'id',
        function: 'count',
        precision: 'day',
        range: '30 days',
        filter: { event_name: { _eq: 'page_view' } },
        color: '#22D3EE',
      },
    },
    {
      name: 'Weekly Early-Access Signups',
      icon: 'bar_chart',
      color: '#6366F1',
      type: 'time-series',
      position_x: 19,
      position_y: 7,
      width: 18,
      height: 10,
      show_header: true,
      options: {
        collection: 'regina_leads',
        dateField: 'created_at',
        valueField: 'id',
        function: 'count',
        precision: 'week',
        range: '90 days',
        color: '#6366F1',
      },
    },
    {
      name: 'Average Requested vCPU',
      icon: 'memory',
      color: '#10B981',
      type: 'metric',
      position_x: 1,
      position_y: 17,
      width: 9,
      height: 6,
      show_header: true,
      options: { collection: 'regina_configurations', field: 'cpu', function: 'avg', decimals: 1, suffix: ' vCPU' },
    },
    {
      name: 'Average Requested RAM',
      icon: 'storage',
      color: '#22D3EE',
      type: 'metric',
      position_x: 10,
      position_y: 17,
      width: 9,
      height: 6,
      show_header: true,
      options: { collection: 'regina_configurations', field: 'ram', function: 'avg', decimals: 1, suffix: ' GB' },
    },
    {
      name: 'Recent Early-Access Leads (Product · Region · Intent)',
      icon: 'list',
      color: '#6366F1',
      type: 'list',
      position_x: 19,
      position_y: 17,
      width: 18,
      height: 12,
      show_header: true,
      options: {
        collection: 'regina_leads',
        limit: 15,
        sortField: 'created_at',
        sortDirection: 'desc',
        displayTemplate: '{{email}} · {{product_slug}} · {{preferred_region}} · {{purchase_intent}} · {{current_provider}}',
      },
    },
    {
      name: 'Qualitative Hosting Feedback',
      icon: 'forum',
      color: '#10B981',
      type: 'list',
      position_x: 1,
      position_y: 23,
      width: 18,
      height: 10,
      show_header: true,
      options: {
        collection: 'regina_feedback',
        limit: 15,
        sortField: 'created_at',
        sortDirection: 'desc',
        displayTemplate: '[{{product_slug}} / {{current_provider}}] {{message}}',
      },
    },
  ];

  for (const panel of panels) {
    if (existingPanelNames.has(panel.name)) continue;
    const res = await api('/panels', {
      method: 'POST',
      body: JSON.stringify({ dashboard: dashboardId, ...panel }),
    });
    if (!res.ok) {
      console.warn(`  [warn] panel "${panel.name}" failed: ${res.status} ${JSON.stringify(res.json)}`);
    } else {
      console.log(`  [+] panel "${panel.name}"`);
    }
  }
}

async function main() {
  console.log(`Bootstrapping Regina Cloud Directus schema at ${DIRECTUS_URL}...`);
  const adminToken = await getAdminToken();
  const api = makeClient(adminToken);

  console.log('\n[1/4] Ensuring isolated regina_* collections and relations...');
  for (const def of REGINA_COLLECTIONS) {
    await ensureCollection(api, def);
  }

  await ensureRelation(api, {
    collection: 'regina_plans',
    field: 'product_id',
    related_collection: 'regina_products',
  });
  await ensureRelation(api, {
    collection: 'regina_configurations',
    field: 'lead_id',
    related_collection: 'regina_leads',
  });
  await ensureRelation(api, {
    collection: 'regina_feedback',
    field: 'lead_id',
    related_collection: 'regina_leads',
  });

  await setupIsolatedRbac(api);

  console.log('\n[3/4] Seeding catalogue, pricing rules, experiments, and preserved legacy votes...');
  for (const prod of DEFAULT_PRODUCTS) {
    await ensureSeedItem(api, 'regina_products', prod.id, prod);
  }
  for (const plan of DEFAULT_PLANS) {
    await ensureSeedItem(api, 'regina_plans', plan.id, plan);
  }
  await ensureSeedItem(api, 'regina_settings', 1, DEFAULT_SETTINGS);
  for (const exp of DEFAULT_EXPERIMENTS) {
    await ensureSeedItem(api, 'regina_experiments', exp.id, exp);
  }

  // Import aggregated historical SQLite votes if path provided
  const legacyVotes = [];
  if (LEGACY_SQLITE_PATH && existsSync(LEGACY_SQLITE_PATH)) {
    const db = new DatabaseSync(LEGACY_SQLITE_PATH, { readOnly: true });
    const rows = db.prepare('SELECT plan, timing, total FROM votes ORDER BY plan, timing').all();
    db.close();
    for (const row of rows) {
      legacyVotes.push({
        id: `legacy-${String(row.plan).toLowerCase()}-${String(row.timing).toLowerCase()}`,
        source: 'regina-preview-sqlite',
        plan_name: String(row.plan),
        timing: String(row.timing),
        total_votes: Number(row.total),
        imported_at: new Date().toISOString(),
        notes:
          'Aggregated historical vote preserved from /opt/regina-preview/data/regina.db. Never converted into an individual lead.',
      });
    }
  }
  for (const vote of legacyVotes) {
    await ensureSeedItem(api, 'regina_legacy_votes', vote.id, vote);
  }
  console.log(`  [ok] seeded ${DEFAULT_PRODUCTS.length} products, ${DEFAULT_PLANS.length} plans, ${legacyVotes.length} legacy vote rows`);

  await setupInsightsDashboard(api);

  console.log('\nDirectus bootstrap complete.');
}

main().catch((err) => {
  console.error('Bootstrap failed:', err);
  process.exit(1);
});
