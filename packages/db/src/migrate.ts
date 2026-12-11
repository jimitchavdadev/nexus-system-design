import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Pool } from 'pg';

export async function runMigrations(
  pool: Pool,
  migrationsDir: string,
  direction: 'up' | 'down',
  steps = Number.MAX_SAFE_INTEGER
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const appliedRes = await pool.query<{ version: string }>(
    'SELECT version FROM schema_migrations ORDER BY version ASC'
  );
  const applied = new Set(appliedRes.rows.map((r) => r.version));
  const files = readdirSync(migrationsDir).sort();
  const executed = [];

  if (direction === 'up') {
    for (const file of files) {
      if (!file.endsWith('.up.sql')) continue;
      const version = file.replace(/\.up\.sql$/, '');
      if (applied.has(version)) continue;
      const sql = readFileSync(join(migrationsDir, file), 'utf8');
      await executeMigration(pool, version, sql, 'up');
      executed.push(version);
      if (executed.length >= steps) break;
    }
  } else {
    const downTargets = [...applied].sort().reverse().slice(0, steps);
    for (const version of downTargets) {
      const sql = readFileSync(join(migrationsDir, `${version}.down.sql`), 'utf8');
      await executeMigration(pool, version, sql, 'down');
      executed.push(version);
    }
  }
  return executed;
}

async function executeMigration(
  pool: Pool,
  version: string,
  sql: string,
  direction: 'up' | 'down'
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    if (direction === 'up') {
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [version]);
    } else {
      await client.query('DELETE FROM schema_migrations WHERE version = $1', [version]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
