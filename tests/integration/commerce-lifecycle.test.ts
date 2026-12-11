import { randomUUID } from 'node:crypto';
import { withTenantTx } from '@nexus/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Phase 1 Commerce Lifecycle & Correctness Gates', () => {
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

  async function bootstrapTenantAndUsers() {
    await harness.app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      payload: { slug: 't1', name: 'Tenant One' },
    });
    const retailerRes = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        tenantSlug: 't1', email: 'ret@t1.local', password: 'Password123!',
        fullName: 'Retailer', role: 'RETAILER',
      },
    });
    const customerRes = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        tenantSlug: 't1', email: 'cust@t1.local', password: 'Password123!',
        fullName: 'Customer', role: 'CUSTOMER',
      },
    });
    const retailer = retailerRes.json();
    const customer = customerRes.json();

    const storeRes = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/stores',
      headers: { authorization: `Bearer ${retailer.accessToken}` },
      payload: { name: 'Main Depot' },
    });
    const storeId = storeRes.json().store.id;

    const prodRes = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/products',
      headers: { authorization: `Bearer ${retailer.accessToken}` },
      payload: {
        storeId, title: 'Scanner Pro', category: 'Tech',
        priceCents: 5000, skuCode: 'SKU-100', initialStock: 5,
      },
    });
    const product = prodRes.json().product;
    return { retailer, customer, product };
  }

  it('enforces duplicate registration rejection, refresh rotation & reuse family revocation', async () => {
    const { customer } = await bootstrapTenantAndUsers();

    const dup = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      payload: {
        tenantSlug: 't1', email: 'cust@t1.local', password: 'Password123!',
        fullName: 'Dup', role: 'CUSTOMER',
      },
    });
    expect(dup.statusCode).toBe(409);

    const r1 = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: customer.refreshToken },
    });
    expect(r1.statusCode).toBe(200);
    const rotated = r1.json();
    expect(rotated.refreshToken).not.toBe(customer.refreshToken);

    // Reusing old token triggers family revocation
    const reuse = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: customer.refreshToken },
    });
    expect(reuse.statusCode).toBe(401);

    // New token in same revoked family is now rejected too
    const nextTry = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refreshToken: rotated.refreshToken },
    });
    expect(nextTry.statusCode).toBe(401);
  });

  it('supports idempotent order creation, payment failure release, cancellation refund & zero-sum ledger', async () => {
    const { customer, product } = await bootstrapTenantAndUsers();
    const idemKey = randomUUID();

    // 1. First order succeeds
    const o1 = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${customer.accessToken}`, 'idempotency-key': idemKey },
      payload: { items: [{ productId: product.id, qty: 2 }], simulatePayment: 'SUCCEED' },
    });
    expect(o1.statusCode).toBe(201);
    const body1 = o1.json();
    expect(body1.order.status).toBe('CONFIRMED');
    expect(body1.order.total_cents).toBe(10000);
    expect(body1.payment.status).toBe('SUCCEEDED');

    // 2. Idempotent replay returns same order with 200
    const replay = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${customer.accessToken}`, 'idempotency-key': idemKey },
      payload: { items: [{ productId: product.id, qty: 2 }], simulatePayment: 'SUCCEED' },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().order.id).toBe(body1.order.id);
    expect(replay.json().replayed).toBe(true);

    // 3. Same key with mismatched payload returns 409
    const mismatch = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${customer.accessToken}`, 'idempotency-key': idemKey },
      payload: { items: [{ productId: product.id, qty: 1 }], simulatePayment: 'SUCCEED' },
    });
    expect(mismatch.statusCode).toBe(409);

    // 4. Payment failure releases reserved stock
    const failOrder = await harness.app.inject({
      method: 'POST',
      url: '/api/v1/orders',
      headers: { authorization: `Bearer ${customer.accessToken}`, 'idempotency-key': randomUUID() },
      payload: { items: [{ productId: product.id, qty: 3 }], simulatePayment: 'FAIL' },
    });
    expect(failOrder.statusCode).toBe(201);
    expect(failOrder.json().order.status).toBe('FAILED');
    expect(failOrder.json().payment.status).toBe('FAILED');

    const invAfterFail = await harness.app.inject({
      method: 'GET',
      url: '/api/v1/inventory',
      headers: { authorization: `Bearer ${customer.accessToken}` },
    });
    expect(invAfterFail.json().items[0].on_hand).toBe(3);
    expect(invAfterFail.json().items[0].reserved).toBe(0);

    // 5. Cancel confirmed order refunds payment & restores stock
    const cancelRes = await harness.app.inject({
      method: 'POST',
      url: `/api/v1/orders/${body1.order.id}/cancel`,
      headers: { authorization: `Bearer ${customer.accessToken}` },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().order.status).toBe('CANCELLED');
    expect(cancelRes.json().payment.status).toBe('REFUNDED');

    const invAfterCancel = await harness.app.inject({
      method: 'GET',
      url: '/api/v1/inventory',
      headers: { authorization: `Bearer ${customer.accessToken}` },
    });
    expect(invAfterCancel.json().items[0].on_hand).toBe(5);

    const ledgerSum = await withTenantTx(harness.pool, customer.user.tenantId, async (c) => {
      const r = await c.query<{ sum: string }>('SELECT COALESCE(SUM(amount_signed), 0)::text AS sum FROM ledger_entries');
      return Number(r.rows[0]!.sum);
    });
    expect(ledgerSum).toBe(0);
  });
});
