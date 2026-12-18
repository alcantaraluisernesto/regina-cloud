import { buildApp } from './app.js';

async function main() {
  const { app, config } = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down Regina Cloud API gracefully');
    await app.close();
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    { host: config.host, port: config.port, storage: config.storageDriver },
    'Regina Cloud API listening',
  );
}

main().catch((err) => {
  console.error('Fatal API startup error:', err);
  process.exit(1);
});
