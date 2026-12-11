import { resolve } from 'node:path';
import { createPool } from './pool.js';
import { runMigrations } from './migrate.js';

const direction = (process.argv[2] ?? 'up') as 'up' | 'down';
const stepsArg = process.argv[3] ? Number(process.argv[3]) : Number.MAX_SAFE_INTEGER;
const dbUrl =
  process.env.DATABASE_ADMIN_URL ??
  'postgres://nexus_migrator:nexus_migrator_dev@127.0.0.1:5432/nexus_dev';
const migrationsDir = resolve(process.cwd(), '../../services/core-commerce/migrations');

const pool = createPool(dbUrl, 3);
try {
  const executed = await runMigrations(pool, migrationsDir, direction, stepsArg);
  console.log(`Migrations (${direction}):`, executed.length ? executed.join(', ') : 'none');
} finally {
  await pool.end();
}
