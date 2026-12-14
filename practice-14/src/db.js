import { Pool } from 'pg';

export function createPool(connectionString, { logger } = {}) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 10000,
    allowExitOnIdle: true,
  });
  pool.on('error', (error) => {
    logger?.error('database_idle_connection_error', { code: error.code });
  });
  return pool;
}
