import { randomUUID } from 'node:crypto';
import { withTenantTx } from '@nexus/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Mandatory Concurrency Gate: Stock=1 Race Prevention', () => {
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

  it('allows exactly 1 winner and 1 rejection when 2 buyers race for stock=1', async () => {
    await harness.app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      payload: { slug: 'race', name: 'Race Tenant' },
    });

    const ret = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          tenantSlug: 'race', email: 'ret@race.local', password: 'Password123!',
          fullName: 'Retailer', role: 'RETAILER',
        },
      })
    ).json();

    const buyerA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          tenantSlug: 'race', email: 'a@race.local', password: 'Password123!',
          fullName: 'Buyer A', role: 'CUSTOMER',
        },
      })
    ).json();

    const buyerB = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          tenantSlug: 'race', email: 'b@race.local', password: 'Password123!',
          fullName: 'Buyer B', role: 'CUSTOMER',
        },
      })
    ).json();

    const storeId = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/stores',
        headers: { authorization: `Bearer ${ret.accessToken}` },
        payload: { name: 'Race Depot' },
      })
    ).json().store.id;

    const productId = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/products',
        headers: { authorization: `Bearer ${ret.accessToken}` },
        payload: {
          storeId, title: 'Last Unit GPU', category: 'Hardware',
          priceCents: 99900, skuCode: 'SKU-LAST-1', initialStock: 1,
        },
      })
    ).json().product.id;

    const [resA, resB] = await Promise.all([
      harness.app.inject({
        method: 'POST',
        url: '/api/v1/orders',
        headers: { authorization: `Bearer ${buyerA.accessToken}`, 'idempotency-key': randomUUID() },
        payload: { items: [{ productId, qty: 1 }], simulatePayment: 'SUCCEED' },
      }),
      harness.app.inject({
        method: 'POST',
        url: '/api/v1/orders',
        headers: { authorization: `Bearer ${buyerB.accessToken}`, 'idempotency-key': randomUUID() },
        payload: { items: [{ productId, qty: 1 }], simulatePayment: 'SUCCEED' },
      }),
    ]);

    const statuses = [resA.statusCode, resB.statusCode].sort();
    expect(statuses).toEqual([201, 409]);

    const rejected = resA.statusCode === 409 ? resA.json() : resB.json();
    expect(rejected.error.code).toBe('INSUFFICIENT_STOCK');

    const dbState = await withTenantTx(harness.pool, ret.user.tenantId, async (c) => {
      const inv = await c.query<{ on_hand: number; reserved: number }>(
        'SELECT on_hand, reserved FROM inventory_items WHERE product_id = $1',
        [productId]
      );
      const ordCount = await c.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM orders');
      const payCount = await c.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM payment_intents WHERE status = 'SUCCEEDED'`
      );
      return {
        inv: inv.rows[0]!,
        orders: Number(ordCount.rows[0]!.count),
        payments: Number(payCount.rows[0]!.count),
      };
    });

    expect(dbState.inv.on_hand).toBe(0);
    expect(dbState.inv.reserved).toBe(0);
    expect(dbState.orders).toBe(1);
    expect(dbState.payments).toBe(1);
  });
});
