import { randomUUID } from 'node:crypto';
import { withTenantTx, withTx } from '@nexus/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Security Gate: Multi-Tenant RLS, RBAC, IDOR & JWT Integrity', () => {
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

  it('blocks cross-tenant access at both HTTP API and PostgreSQL RLS layers', async () => {
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'alpha', name: 'Alpha' } });
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'beta', name: 'Beta' } });

    const retA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { tenantSlug: 'alpha', email: 'ret@a.local', password: 'Password123!', fullName: 'Ret A', role: 'RETAILER' },
      })
    ).json();

    const custA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { tenantSlug: 'alpha', email: 'cust@a.local', password: 'Password123!', fullName: 'Cust A', role: 'CUSTOMER' },
      })
    ).json();

    const custB = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: { tenantSlug: 'beta', email: 'cust@b.local', password: 'Password123!', fullName: 'Cust B', role: 'CUSTOMER' },
      })
    ).json();

    const storeA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/stores',
        headers: { authorization: `Bearer ${retA.accessToken}` },
        payload: { name: 'Alpha Store' },
      })
    ).json().store;

    const prodA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/products',
        headers: { authorization: `Bearer ${retA.accessToken}` },
        payload: { storeId: storeA.id, title: 'Secret Alpha SKU', category: 'Sec', priceCents: 1200, skuCode: 'A-1', initialStock: 5 },
      })
    ).json().product;

    const orderA = (
      await harness.app.inject({
        method: 'POST',
        url: '/api/v1/orders',
        headers: { authorization: `Bearer ${custA.accessToken}`, 'idempotency-key': randomUUID() },
        payload: { items: [{ productId: prodA.id, qty: 1 }] },
      })
    ).json().order;

    // 1. Tenant B API calls see zero Tenant A data and cannot IDOR-cancel Tenant A order
    const bProducts = await harness.app.inject({
      method: 'GET',
      url: '/api/v1/products',
      headers: { authorization: `Bearer ${custB.accessToken}` },
    });
    expect(bProducts.json().items).toHaveLength(0);

    const bCancelA = await harness.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${orderA.id}/cancel`,
      headers: { authorization: `Bearer ${custB.accessToken}` },
    });
    expect(bCancelA.statusCode).toBe(404);

    // 2. Direct SQL under nexus_app (NOBYPASSRLS) with Tenant B context returns 0 rows
    const rlsVisibleToB = await withTenantTx(harness.pool, custB.user.tenantId, async (c) => {
      const r = await c.query('SELECT id FROM products WHERE id = $1', [prodA.id]);
      return r.rows.length;
    });
    expect(rlsVisibleToB).toBe(0);

    // 3. Direct SQL without setting app.current_tenant_id returns 0 rows
    const rlsUnscoped = await withTx(harness.pool, async (c) => {
      const r = await c.query('SELECT id FROM orders');
      return r.rows.length;
    });
    expect(rlsUnscoped).toBe(0);

    // 4. RBAC: Customer cannot call Retailer/Admin routes
    const escalations = await Promise.all([
      harness.app.inject({
        method: 'POST',
        url: '/api/v1/products',
        headers: { authorization: `Bearer ${custA.accessToken}` },
        payload: { storeId: storeA.id, title: 'Hack', category: 'X', priceCents: 100, skuCode: 'H1', initialStock: 1 },
      }),
      harness.app.inject({
        method: 'GET',
        url: '/api/v1/admin/audit-logs',
        headers: { authorization: `Bearer ${custA.accessToken}` },
      }),
      harness.app.inject({
        method: 'GET',
        url: '/api/v1/admin/ledger',
        headers: { authorization: `Bearer ${custA.accessToken}` },
      }),
    ]);
    for (const r of escalations) expect(r.statusCode).toBe(403);

    // 5. Tampered alg=none JWT rejected
    const parts = custA.accessToken.split('.');
    const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const badJwt = `${algNoneHeader}.${parts[1]}.`;
    const tampered = await harness.app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${badJwt}` },
    });
    expect(tampered.statusCode).toBe(401);
  });
});
