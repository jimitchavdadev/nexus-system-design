import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createPool, runMigrations, withTenantTx } from '@nexus/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  dispatchNotificationsInTx,
  enqueueNotificationInTx,
} from '../../services/core-commerce/src/modules/notification/index.js';
import { createTestHarness, resetTestDatabase, TEST_ADMIN_URL } from '../helpers/test-env.js';

describe('Phase 1 Notifications Retry & Migration Rollback', () => {
  let harness: ReturnType<typeof createTestHarness>;

  beforeAll(() => {
    harness = createTestHarness();
  });

  beforeEach(async () => {
    await resetTestDatabase();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  it('retries failed notifications up to dead-letter and verifies up/down/up migrations', async () => {
    await harness.app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      payload: { slug: 'notif', name: 'Notif Tenant' },
    });
    const customer = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          tenantSlug: 'notif', email: 'n@notif.local', password: 'Password123!',
          fullName: 'Notif User', role: 'CUSTOMER',
        },
      })
    ).json();

    const res = await withTenantTx(harness.pool, customer.user.tenantId, async (c) => {
      await enqueueNotificationInTx(c, customer.user.tenantId, customer.user.id, 'Webhook', 'Test', 'WEBHOOK_SIM');
      const d1 = await dispatchNotificationsInTx(c, true);
      await c.query(`UPDATE notifications SET next_retry_at = now() - interval '1 second'`);
      const d2 = await dispatchNotificationsInTx(c, true);
      await c.query(`UPDATE notifications SET next_retry_at = now() - interval '1 second'`);
      const d3 = await dispatchNotificationsInTx(c, true);
      return { d1, d2, d3 };
    });

    expect(res.d1.retried).toBe(1);
    expect(res.d2.retried).toBe(1);
    expect(res.d3.deadLettered).toBe(1);

    const adminPool = createPool(TEST_ADMIN_URL, 2);
    try {
      const dir = resolve(process.cwd(), 'services/core-commerce/migrations');
      const latest = readdirSync(dir)
        .filter((f) => f.endsWith('.up.sql'))
        .sort()
        .pop()!
        .replace(/\.up\.sql$/, '');
      const down = await runMigrations(adminPool, dir, 'down', 1);
      expect(down).toEqual([latest]);
      const up = await runMigrations(adminPool, dir, 'up', 1);
      expect(up).toEqual([latest]);
    } finally {
      await adminPool.end();
    }
  });
});
