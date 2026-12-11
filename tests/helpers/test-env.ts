import { resolve } from 'node:path';
import { createPool, runMigrations } from '@nexus/db';
import { buildCoreApp } from '../../services/core-commerce/src/app.js';
import type { AppConfig } from '../../services/core-commerce/src/config.js';

export const TEST_APP_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://nexus_app:nexus_app_dev@127.0.0.1:5432/nexus_test';
export const TEST_ADMIN_URL =
  process.env.TEST_DATABASE_ADMIN_URL ??
  'postgres://nexus_migrator:nexus_migrator_dev@127.0.0.1:5432/nexus_test';

export function makeTestConfig(): AppConfig {
  return {
    port: 0,
    databaseUrl: TEST_APP_URL,
    jwtSecret: 'test-jwt-secret-nexus-phase-1-key',
    accessTtlSeconds: 900,
    refreshTtlSeconds: 3600,
  };
}

export async function resetTestDatabase() {
  const adminPool = createPool(TEST_ADMIN_URL, 3);
  try {
    const migrationsDir = resolve(process.cwd(), 'services/core-commerce/migrations');
    await runMigrations(adminPool, migrationsDir, 'up');
    await adminPool.query(
      `TRUNCATE TABLE deliveries, couriers, stock_transfers, warehouse_batches, warehouses,
       inbox_processed_events, outbox_events, contacts, shared_documents, short_links, product_reviews,
       notifications, ledger_entries, payment_intents, order_items, orders,
       cart_items, inventory_reservations, inventory_items, products, stores,
       audit_logs, refresh_sessions, users, tenants CASCADE`
    );
  } finally {
    await adminPool.end();
  }
}

export function createTestHarness() {
  return buildCoreApp(makeTestConfig());
}
