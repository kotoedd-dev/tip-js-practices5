import { createApp } from './app.js';
import { readConfig } from './config.js';
import { createPool } from './db.js';
import { createShutdown } from './lifecycle.js';
import { createLogger } from './logger.js';
import { createPostgresStore } from './store.js';

let pool;
let logger = createLogger();

try {
  const config = readConfig();
  logger = createLogger({ level: config.logLevel });
  pool = createPool(config.connectionString, { logger });
  const store = createPostgresStore(pool);
  if (!(await store.ping())) {
    throw new Error('Проверка соединения с PostgreSQL не прошла.');
  }

  let acceptingTraffic = true;
  const app = createApp({
    store,
    logger,
    releaseVersion: config.releaseVersion,
    enableDebugReset: config.enableDebugReset,
    isAcceptingTraffic: () => acceptingTraffic,
  });

  const server = app.listen(config.port, config.host, () => {
    logger.info('server_started', {
      host: config.host,
      port: config.port,
      version: config.releaseVersion,
    });
  });

  server.once('error', async (error) => {
    logger.error('server_listen_failed', { code: error.code });
    process.exitCode = 1;
    await pool.end();
  });

  const shutdown = createShutdown({
    server,
    pool,
    logger,
    onStart() {
      acceptingTraffic = false;
    },
  });
  for (const signal of ['SIGINT', 'SIGTERM']) {
    process.once(signal, () => {
      shutdown(signal).catch(() => {
        process.exitCode = 1;
        process.stdout.write('', () => process.exit(process.exitCode));
      });
    });
  }
} catch (error) {
  logger.error('server_start_failed', { code: error.code ?? 'STARTUP_ERROR' });
  if (pool) {
    await pool.end().catch(() => {});
  }
  process.exitCode = 1;
}
