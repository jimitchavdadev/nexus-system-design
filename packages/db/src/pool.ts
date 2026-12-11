import { Pool } from 'pg';

export function createPool(connectionString: string, maxConnections = 15): Pool {
  return new Pool({
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 3_000,
    options: '-c statement_timeout=5000',
  });
}
