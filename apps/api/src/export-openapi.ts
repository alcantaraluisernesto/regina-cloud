import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';

async function main() {
  const config = loadConfig({
    ...process.env,
    NODE_ENV: 'test',
    STORAGE_DRIVER: 'sqlite',
    SQLITE_DB_PATH: ':memory:',
    ADMIN_API_TOKEN: 'openapi-export-placeholder-token',
    ANALYTICS_SALT: 'openapi-export-placeholder-salt',
    KMS_MASTER_KEY: 'openapi-export-placeholder-kms-key',
  });

  const { app } = await buildApp({ config });
  await app.ready();
  const spec = app.swagger();
  await app.close();

  const __dirname = dirname(fileURLToPath(import.meta.url));
  const target = resolve(__dirname, '../../../docs/openapi.json');
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  console.log(`Exported OpenAPI spec to ${target}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
