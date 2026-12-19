import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { DEFAULT_V2_CATALOG_PLANS } from '@regina/validation';
import { Pool, type PoolClient } from 'pg';

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
}

export interface SqlExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface V2Database extends SqlExecutor {
  readonly kind: 'pg' | 'pglite';
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  healthCheck(): Promise<boolean>;
  close(): Promise<void>;
}

const DEFAULT_TEMPLATES = [
  ['docker', 'Docker Engine & Compose', 'v2.0.0', 'runtime', 2, 20, true, 'Hardened Docker CE with Compose plugin and log rotation.'],
  ['postgresql', 'PostgreSQL 17 (Local-Only)', 'v2.0.0', 'database', 2, 20, true, 'PostgreSQL bound strictly to 127.0.0.1:5432 with automated local backups.'],
  ['java', 'OpenJDK 21 LTS', 'v2.0.0', 'runtime', 2, 20, true, 'Temurin OpenJDK 21 runtime prepared for JVM services.'],
  ['spring-boot', 'Spring Boot Managed Environment', 'v2.0.0', 'application', 4, 40, true, 'OpenJDK 21 + systemd service wrapper + reverse proxy ready for Spring Boot JARs.'],
  ['nodejs', 'Node.js 24 LTS Runtime', 'v2.0.0', 'runtime', 2, 20, true, 'Node.js 24 LTS with systemd supervision and Caddy HTTPS reverse proxy.'],
  ['wordpress', 'WordPress', 'v2.0.0', 'marketplace', 2, 20, false, 'Post-pilot P1 marketplace template.'],
  ['redis', 'Redis 7 (Local-Only)', 'v2.0.0', 'marketplace', 2, 20, false, 'Post-pilot P1 marketplace template.'],
  ['mysql', 'MySQL 8 (Local-Only)', 'v2.0.0', 'marketplace', 4, 40, false, 'Post-pilot P1 marketplace template.'],
  ['ollama', 'Ollama Local LLM', 'v2.0.0', 'marketplace', 16, 160, false, 'Post-pilot P1 marketplace template (requires >= 16 GB RAM).'],
  ['n8n', 'n8n Workflow Automation', 'v2.0.0', 'marketplace', 4, 40, false, 'Post-pilot P1 marketplace template.'],
  ['coolify', 'Coolify Self-Hosted PaaS', 'v2.0.0', 'marketplace', 4, 40, false, 'Post-pilot P1 marketplace template.'],
  ['minio', 'MinIO Object Storage', 'v2.0.0', 'marketplace', 4, 80, false, 'Post-pilot P1 marketplace template.'],
] as const;

const MIGRATION_FILES = [
  { version: '001_v2_initial', file: '001_v2_initial.sql' },
  {
    version: '002_v2_1_simplified_registration_and_access',
    file: '002_v2_1_simplified_registration_and_access.sql',
  },
] as const;

function loadMigrationSql(fileName: string): string {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(__dirname, `../../../../infrastructure/postgres/migrations/${fileName}`),
    resolve(process.cwd(), `infrastructure/postgres/migrations/${fileName}`),
    resolve(process.cwd(), `../../infrastructure/postgres/migrations/${fileName}`),
  ];
  for (const p of candidates) {
    try {
      return readFileSync(p, 'utf8');
    } catch {
      // try next path
    }
  }
  throw new Error(`Could not locate ${fileName} migration file.`);
}

async function seedInitialData(db: V2Database): Promise<void> {
  await db.query(
    `INSERT INTO platform_runtime_config (id, mode, kill_switch, max_servers_per_org, ai_daily_queries_per_user, ai_monthly_budget_gbp_minor)
     VALUES (1, 'simulation', FALSE, 3, 50, 5000)
     ON CONFLICT (id) DO NOTHING`,
  );

  await db.query(
    `INSERT INTO cloud_providers (id, name, status, capabilities)
     VALUES ('hetzner', 'Hetzner Cloud', 'simulated', '{"regions":["nbg1","fsn1","hel1"],"mode":"simulation"}'::jsonb)
     ON CONFLICT (id) DO NOTHING`,
  );

  for (const plan of DEFAULT_V2_CATALOG_PLANS) {
    await db.query(
      `INSERT INTO plans (
         id, slug, name, hetzner_server_type, vcpu, ram_gb, disk_gb,
         base_cost_eur_minor, monthly_price_gbp_minor, managed_stack_gbp_minor,
         backup_gbp_minor, ipv4_gbp_minor, available_locations, is_active, price_version
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15)
       ON CONFLICT (id) DO NOTHING`,
      [
        plan.id,
        plan.slug,
        plan.name,
        plan.hetzner_server_type,
        plan.vcpu,
        plan.ram_gb,
        plan.disk_gb,
        plan.base_cost_eur_minor,
        plan.monthly_price_gbp_minor,
        plan.managed_stack_gbp_minor,
        plan.backup_gbp_minor,
        plan.ipv4_gbp_minor,
        JSON.stringify(plan.available_locations),
        plan.is_active,
        plan.price_version,
      ],
    );
  }

  for (const [slug, name, version, category, minRam, minDisk, pilotEnabled, desc] of DEFAULT_TEMPLATES) {
    await db.query(
      `INSERT INTO templates (slug, name, version, category, min_ram_gb, min_disk_gb, pilot_enabled, description)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (slug) DO NOTHING`,
      [slug, name, version, category, minRam, minDisk, pilotEnabled, desc],
    );
  }
}

class PgDatabase implements V2Database {
  readonly kind = 'pg' as const;
  constructor(private readonly pool: Pool) {}

  async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
    const res = await this.pool.query(sql, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? 0 };
  }

  async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    const client: PoolClient = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn({
        query: async <R = Record<string, unknown>>(sql: string, params?: unknown[]) => {
          const res = await client.query(sql, params);
          return { rows: res.rows as R[], rowCount: res.rowCount ?? 0 };
        },
      });
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      const res = await this.query<{ ok: number }>('SELECT 1 AS ok');
      return res.rows[0]?.ok === 1;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class PgliteDatabase implements V2Database {
  readonly kind = 'pglite' as const;
  private txChain: Promise<unknown> = Promise.resolve();
  constructor(private readonly pglite: PGlite) {}

  async query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>> {
    const res = await this.pglite.query<T>(sql, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  }

  async transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    // Serialize PGlite transactions cleanly just like PostgreSQL row/table locking
    const run = this.txChain.then(async () => {
      return this.pglite.transaction(async (tx) => {
        return fn({
          query: async <R = Record<string, unknown>>(sql: string, params?: unknown[]) => {
            const res = await tx.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        });
      });
    });
    this.txChain = run.catch(() => undefined);
    return run;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const res = await this.query<{ ok: number }>('SELECT 1 AS ok');
      return res.rows[0]?.ok === 1;
    } catch {
      return false;
    }
  }

  async close(): Promise<void> {
    await this.pglite.close();
  }
}

export async function createV2Database(databaseUrl?: string): Promise<V2Database> {
  const migrations = MIGRATION_FILES.map((m) => ({
    version: m.version,
    sql: loadMigrationSql(m.file),
  }));
  let db: V2Database;

  if (databaseUrl && databaseUrl.startsWith('postgres')) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    db = new PgDatabase(pool);
    for (const m of migrations) {
      await db.query(m.sql);
    }
  } else {
    const pglite = new PGlite(databaseUrl && databaseUrl !== ':memory:' ? databaseUrl : undefined);
    await pglite.waitReady;
    for (const m of migrations) {
      await pglite.exec(m.sql);
    }
    db = new PgliteDatabase(pglite);
  }

  for (const m of migrations) {
    await db.query(
      `INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING`,
      [m.version],
    );
  }
  await seedInitialData(db);
  return db;
}
