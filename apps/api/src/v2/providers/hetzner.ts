import { createHash } from 'node:crypto';
import type { V2CatalogPlan } from '@regina/types';
import { DEFAULT_V2_CATALOG_PLANS } from '@regina/validation';

export interface ProviderServerInfo {
  external_id: string;
  external_order_ref: string;
  name: string;
  location: string;
  server_type: string;
  status: 'running' | 'off' | 'initializing';
  ip_address: string;
  ssh_host_fingerprint: string;
  labels: Record<string, string>;
  is_simulated: boolean;
}

export interface CreateProviderServerInput {
  external_order_ref: string;
  name: string;
  server_type: string;
  location: string;
  image: string;
  ssh_public_key: string;
  cloud_init_user_data: string;
  labels: Record<string, string>;
}

export interface ProviderTestResult {
  ok: boolean;
  summary: string;
  missing_permissions: string[];
  details?: Record<string, unknown>;
}

export interface HetznerAdapter {
  readonly isSimulated: boolean;
  testConnection(token: string, expectedProject?: string): Promise<ProviderTestResult>;
  listCatalog(): Promise<V2CatalogPlan[]>;
  findServerByOrderRef(orderRef: string): Promise<ProviderServerInfo | null>;
  createServer(input: CreateProviderServerInput): Promise<ProviderServerInfo>;
  getServer(externalId: string): Promise<ProviderServerInfo | null>;
  powerAction(externalId: string, action: 'reboot' | 'power_off' | 'power_on'): Promise<ProviderServerInfo>;
  resetServerPassword(externalId: string, cryptHash: string): Promise<void>;
  deleteServer(externalId: string): Promise<void>;
  listAllServers(): Promise<ProviderServerInfo[]>;
  verifyTemplateServices(externalId: string): Promise<{ ok: boolean; reason?: string }>;
}

export interface SimulatedHetznerFaults {
  failRateLimitTimes?: number;
  loseResponseAfterCreateForOrder?: string | null;
  outOfStockLocations?: Set<string>;
  failServiceVerificationForOrder?: string | null;
  failPermanentForOrder?: string | null;
  removedLocationsFromCatalog?: Set<string>;
}

export class SimulatedHetznerAdapter implements HetznerAdapter {
  readonly isSimulated = true;
  private servers = new Map<string, ProviderServerInfo>();
  private cloudInitByOrderRef = new Map<string, string>();
  private passwordHashByExternalId = new Map<string, string>();
  private rateLimitRemaining = 0;
  readonly faults: SimulatedHetznerFaults = {
    outOfStockLocations: new Set(),
    removedLocationsFromCatalog: new Set(),
  };

  setFaults(partial: Partial<SimulatedHetznerFaults>): void {
    Object.assign(this.faults, partial);
    if (typeof partial.failRateLimitTimes === 'number') {
      this.rateLimitRemaining = partial.failRateLimitTimes;
    }
  }

  injectOrphanServer(server: ProviderServerInfo): void {
    this.servers.set(server.external_id, server);
  }

  getLastCloudInitForTesting(orderRef: string): string | null {
    return this.cloudInitByOrderRef.get(orderRef) ?? null;
  }

  getPasswordHashForTesting(externalId: string): string | null {
    return this.passwordHashByExternalId.get(externalId) ?? null;
  }

  async testConnection(token: string, expectedProject?: string): Promise<ProviderTestResult> {
    if (!token || token.startsWith('invalid') || token.length < 12) {
      return {
        ok: false,
        summary: 'Simulated Hetzner token rejected (401 Unauthorized).',
        missing_permissions: ['read:locations', 'write:servers'],
      };
    }
    if (token.startsWith('readonly_')) {
      return {
        ok: false,
        summary: 'Token has read-only access; server provisioning requires read+write scope.',
        missing_permissions: ['write:servers'],
      };
    }
    return {
      ok: true,
      summary: `Simulated Hetzner Cloud connection verified (read-only check; project=${expectedProject || 'regina-customers-sim'}).`,
      missing_permissions: [],
      details: { locations: ['nbg1', 'fsn1', 'hel1'], simulated: true },
    };
  }

  async listCatalog(): Promise<V2CatalogPlan[]> {
    const removed = this.faults.removedLocationsFromCatalog ?? new Set<string>();
    return DEFAULT_V2_CATALOG_PLANS.map((plan) => ({
      ...plan,
      available_locations: plan.available_locations.filter((loc) => !removed.has(loc)),
    }));
  }

  async findServerByOrderRef(orderRef: string): Promise<ProviderServerInfo | null> {
    for (const s of this.servers.values()) {
      if (s.external_order_ref === orderRef) return { ...s };
    }
    return null;
  }

  async createServer(input: CreateProviderServerInput): Promise<ProviderServerInfo> {
    if (this.rateLimitRemaining > 0) {
      this.rateLimitRemaining -= 1;
      const err = new Error('PROVIDER_RATE_LIMITED: Hetzner API temporary 429 rate limit.');
      (err as Error & { transient?: boolean }).transient = true;
      throw err;
    }

    if (this.faults.outOfStockLocations?.has(input.location)) {
      const err = new Error(`REGION_UNAVAILABLE: Location ${input.location} is out of stock.`);
      (err as Error & { code?: string }).code = 'REGION_UNAVAILABLE';
      throw err;
    }

    if (this.faults.failPermanentForOrder === input.external_order_ref) {
      const err = new Error('PERMANENT_PROVIDER_ERROR: Hardware provisioning failed permanently.');
      (err as Error & { permanent?: boolean }).permanent = true;
      throw err;
    }

    // Deterministic unique external ID & private-range simulated IP (RFC 5737 TEST-NET-3)
    const hash = createHash('sha256').update(input.external_order_ref).digest();
    const externalId = `sim-hcloud-${hash.subarray(0, 6).toString('hex')}`;
    const ip = `203.0.113.${10 + (hash[6] % 220)}`;
    const hostFp = `SHA256:${hash.subarray(8, 30).toString('base64').replace(/=+$/, '')}`;

    const info: ProviderServerInfo = {
      external_id: externalId,
      external_order_ref: input.external_order_ref,
      name: input.name,
      location: input.location,
      server_type: input.server_type,
      status: 'running',
      ip_address: ip,
      ssh_host_fingerprint: hostFp,
      labels: { ...input.labels, regina_order_ref: input.external_order_ref },
      is_simulated: true,
    };

    this.servers.set(externalId, info);
    this.cloudInitByOrderRef.set(input.external_order_ref, input.cloud_init_user_data);

    // VPS-03: Simulate lost network response AFTER cloud server was actually created!
    if (this.faults.loseResponseAfterCreateForOrder === input.external_order_ref) {
      this.faults.loseResponseAfterCreateForOrder = null;
      const err = new Error('NETWORK_TIMEOUT_AFTER_CREATE: Response lost after server creation.');
      (err as Error & { transient?: boolean }).transient = true;
      throw err;
    }

    return { ...info };
  }

  async getServer(externalId: string): Promise<ProviderServerInfo | null> {
    const found = this.servers.get(externalId);
    return found ? { ...found } : null;
  }

  async powerAction(
    externalId: string,
    action: 'reboot' | 'power_off' | 'power_on',
  ): Promise<ProviderServerInfo> {
    const found = this.servers.get(externalId);
    if (!found) throw new Error('SERVER_NOT_FOUND_IN_PROVIDER');
    found.status = action === 'power_off' ? 'off' : 'running';
    return { ...found };
  }

  async resetServerPassword(externalId: string, cryptHash: string): Promise<void> {
    const found = this.servers.get(externalId);
    if (!found) throw new Error('SERVER_NOT_FOUND_IN_PROVIDER');
    if (!cryptHash.startsWith('$6$')) throw new Error('INVALID_CRYPT_HASH');
    this.passwordHashByExternalId.set(externalId, cryptHash);
  }

  async deleteServer(externalId: string): Promise<void> {
    this.servers.delete(externalId);
  }

  async listAllServers(): Promise<ProviderServerInfo[]> {
    return Array.from(this.servers.values()).map((s) => ({ ...s }));
  }

  async verifyTemplateServices(externalId: string): Promise<{ ok: boolean; reason?: string }> {
    const found = this.servers.get(externalId);
    if (!found) return { ok: false, reason: 'Server not found in provider.' };
    if (this.faults.failServiceVerificationForOrder === found.external_order_ref) {
      return { ok: false, reason: 'Template healthcheck failed: PostgreSQL systemd unit inactive.' };
    }
    return { ok: true };
  }
}

export class LiveHetznerAdapter implements HetznerAdapter {
  readonly isSimulated = false;
  constructor(private readonly token: string) {}

  async testConnection(token = this.token): Promise<ProviderTestResult> {
    const res = await fetch('https://api.hetzner.cloud/v1/locations', {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return {
        ok: false,
        summary: `Hetzner Cloud API rejected credentials (HTTP ${res.status}).`,
        missing_permissions: ['read:locations'],
      };
    }
    const json = (await res.json()) as { locations?: { name: string }[] };
    return {
      ok: true,
      summary: `Hetzner Cloud read-only check passed (${json.locations?.length ?? 0} locations visible).`,
      missing_permissions: [],
    };
  }

  async listCatalog(): Promise<V2CatalogPlan[]> {
    return DEFAULT_V2_CATALOG_PLANS;
  }

  async findServerByOrderRef(orderRef: string): Promise<ProviderServerInfo | null> {
    const res = await fetch(
      `https://api.hetzner.cloud/v1/servers?label_selector=${encodeURIComponent(`regina_order_ref=${orderRef}`)}`,
      {
        headers: { Authorization: `Bearer ${this.token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`Hetzner lookup failed (${res.status})`);
    const body = (await res.json()) as { servers: Record<string, unknown>[] };
    const s = body.servers?.[0];
    if (!s) return null;
    const net = (s.public_net as { ipv4?: { ip?: string } } | undefined)?.ipv4?.ip ?? null;
    return {
      external_id: String(s.id),
      external_order_ref: orderRef,
      name: String(s.name),
      location: String((s.datacenter as { location?: { name?: string } })?.location?.name ?? 'nbg1'),
      server_type: String((s.server_type as { name?: string })?.name ?? 'cx23'),
      status: s.status === 'running' ? 'running' : s.status === 'off' ? 'off' : 'initializing',
      ip_address: net || '0.0.0.0',
      ssh_host_fingerprint: 'SHA256:pending-ssh-keyscan',
      labels: (s.labels as Record<string, string>) || {},
      is_simulated: false,
    };
  }

  async createServer(_input: CreateProviderServerInput): Promise<ProviderServerInfo> {
    throw new Error(
      'LIVE_HETZNER_PROVISIONING_REQUIRES_EXPLICIT_PILOT_AUTHORIZATION: Enable after completing simulation & staging gates.',
    );
  }

  async getServer(_externalId: string): Promise<ProviderServerInfo | null> {
    return null;
  }

  async powerAction(): Promise<ProviderServerInfo> {
    throw new Error('LIVE_HETZNER_ACTION_DISABLED_IN_SIMULATION_BUILD');
  }

  async resetServerPassword(): Promise<void> {
    throw new Error('LIVE_HETZNER_ACTION_DISABLED_IN_SIMULATION_BUILD');
  }

  async deleteServer(): Promise<void> {
    throw new Error('LIVE_HETZNER_DELETE_DISABLED_IN_SIMULATION_BUILD');
  }

  async listAllServers(): Promise<ProviderServerInfo[]> {
    return [];
  }

  async verifyTemplateServices(): Promise<{ ok: boolean; reason?: string }> {
    return { ok: false, reason: 'Live host verification requires SSH host probe.' };
  }
}
