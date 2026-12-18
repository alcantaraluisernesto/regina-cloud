import { writeFileSync } from 'node:fs';
import { Redis } from 'ioredis';
import { loadConfig } from '../config.js';
import { createV2Context } from './context.js';
import { createV2Database } from './db.js';
import { drainOutboxAndJobs, runInventoryReconciliation } from './services/provisioning.js';

async function main() {
  const config = loadConfig();
  const db = await createV2Database(config.v2DatabaseUrl);
  const ctx = createV2Context({
    db,
    kmsMasterKey: config.kmsMasterKey,
    simulatedWebhookSecret: config.stripeSimulatedWebhookSecret,
  });

  let redis: Redis | null = null;
  let redisHealthy = false;
  if (config.redisUrl) {
    redis = new Redis(config.redisUrl, {
      maxRetriesPerRequest: 1,
      retryStrategy: (times) => Math.min(times * 1000, 10_000),
    });
    redis.on('ready', () => {
      redisHealthy = true;
      console.log('[worker] Redis queue connection ready');
    });
    redis.on('error', (err) => {
      if (redisHealthy) {
        redisHealthy = false;
        void ctx.createAlert({
          severity: 'warning',
          code: 'REDIS_INTERRUPTED_OUTBOX_FALLBACK',
          message: `Redis queue interrupted (${err.message}); continuing durable PostgreSQL outbox recovery.`,
        });
      }
    });
  }

  let running = true;
  let tickCount = 0;

  const touchHeartbeat = () => {
    try {
      writeFileSync('/tmp/worker-heartbeat', String(Date.now()), 'utf8');
    } catch {
      // ignore heartbeat fs errors
    }
  };

  const loop = async () => {
    while (running) {
      try {
        touchHeartbeat();
        const res = await drainOutboxAndJobs(ctx);
        if (res.processed > 0) {
          console.log(`[worker] Drained ${res.processed} outbox/provisioning jobs`, res.results);
        }
        tickCount += 1;
        // Run periodic inventory reconciliation every ~5 minutes (60 ticks * 5s)
        if (tickCount % 60 === 0) {
          await runInventoryReconciliation(ctx);
        }
      } catch (err) {
        console.error('[worker] Tick error:', err instanceof Error ? err.message : String(err));
      }
      await new Promise((r) => setTimeout(r, 5_000));
    }
  };

  const shutdown = async (signal: string) => {
    console.log(`[worker] Shutting down on ${signal}`);
    running = false;
    if (redis) await redis.quit().catch(() => undefined);
    await db.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  console.log(`[worker] Regina Cloud V2 worker started (db=${db.kind}, redis=${config.redisUrl ? 'configured' : 'disabled'})`);
  await loop();
}

main().catch((err) => {
  console.error('[worker] Fatal startup error:', err);
  process.exit(1);
});
