import { randomUUID } from 'node:crypto';
import { withTenantTx } from '@nexus/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  consumeWithInboxInTx,
  relayOutboxBatch,
} from '../../services/core-commerce/src/modules/outbox/index.js';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Phase 3 Distributed Workflows (Scenarios 3 & 4, Outbox/Inbox, Warehouse)', () => {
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

  it('executes Scenario 3 Saga compensation, Outbox/Inbox idempotency, Warehouse transfer, and Scenario 4 Delivery', async () => {
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'p3', name: 'P3' } });
    const ret = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'p3', email: 'ret@p3.local', password: 'Password123!', fullName: 'Ret Three', role: 'RETAILER' },
    })).json();
    const cust = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'p3', email: 'cust@p3.local', password: 'Password123!', fullName: 'Cust Three', role: 'CUSTOMER' },
    })).json();

    const storeId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/stores', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Depot' },
    })).json().store.id;
    const prodId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/products', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { storeId, title: 'Pallet Scanner', category: 'Tech', priceCents: 15000, skuCode: 'P3-1', initialStock: 4 },
    })).json().product.id;

    // Scenario 3: Payment succeeds, downstream fulfilment fails -> compensating refund & stock release
    const compOrder = await harness.app.inject({
      method: 'POST', url: '/api/v1/orders',
      headers: { authorization: `Bearer ${cust.accessToken}`, 'idempotency-key': randomUUID() },
      payload: { items: [{ productId: prodId, qty: 2 }], simulatePayment: 'SUCCEED', simulatePostPaymentFailure: true },
    });
    expect(compOrder.statusCode).toBe(201);
    expect(compOrder.json().order.status).toBe('FAILED');
    expect(compOrder.json().payment.status).toBe('REFUNDED');

    const inv = await harness.app.inject({
      method: 'GET', url: '/api/v1/inventory', headers: { authorization: `Bearer ${cust.accessToken}` },
    });
    expect(inv.json().items[0].on_hand).toBe(4);

    // Outbox relay & Inbox duplicate-message protection
    const relayed: string[] = [];
    const relayRes = await relayOutboxBatch(harness.pool, cust.user.tenantId, async (evt) => {
      relayed.push(evt.id);
    });
    expect(relayRes.publishedCount).toBe(1);

    const dupResult = await withTenantTx(harness.pool, cust.user.tenantId, async (c) => {
      let sideEffects = 0;
      const r1 = await consumeWithInboxInTx(c, cust.user.tenantId, 'analytics', relayed[0]!, async () => { sideEffects += 1; });
      const r2 = await consumeWithInboxInTx(c, cust.user.tenantId, 'analytics', relayed[0]!, async () => { sideEffects += 1; });
      return { r1, r2, sideEffects };
    });
    expect(dupResult.r1.processed).toBe(true);
    expect(dupResult.r2.duplicate).toBe(true);
    expect(dupResult.sideEffects).toBe(1);

    // Warehouse batch & inter-warehouse transfer
    const wh1 = (await harness.app.inject({
      method: 'POST', url: '/api/v1/warehouses', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'WH-East', region: 'east' },
    })).json().warehouse.id;
    const wh2 = (await harness.app.inject({
      method: 'POST', url: '/api/v1/warehouses', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'WH-West', region: 'west' },
    })).json().warehouse.id;
    await harness.app.inject({
      method: 'POST', url: '/api/v1/warehouses/batches', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { warehouseId: wh1, productId: prodId, batchCode: 'LOT-A', qty: 10 },
    });
    const xfer = await harness.app.inject({
      method: 'POST', url: '/api/v1/warehouses/transfers', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { fromWarehouseId: wh1, toWarehouseId: wh2, productId: prodId, qty: 4 },
    });
    expect(xfer.statusCode).toBe(201);

    // Scenario 4: Confirmed order + Optimal courier matching + PoD
    const okOrderId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/orders',
      headers: { authorization: `Bearer ${cust.accessToken}`, 'idempotency-key': randomUUID() },
      payload: { items: [{ productId: prodId, qty: 1 }] },
    })).json().order.id;

    await harness.app.inject({
      method: 'POST', url: '/api/v1/couriers', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Far Courier', lat: 13.2, lng: 77.9 },
    });
    await harness.app.inject({
      method: 'POST', url: '/api/v1/couriers', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Near Courier', lat: 12.972, lng: 77.595 },
    });

    const assign = await harness.app.inject({
      method: 'POST', url: '/api/v1/deliveries/assign', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { orderId: okOrderId, pickupLat: 12.9716, pickupLng: 77.5946, priority: 3 },
    });
    expect(assign.statusCode).toBe(201);
    expect(assign.json().match.courier.name).toBe('Near Courier');
  });
});
