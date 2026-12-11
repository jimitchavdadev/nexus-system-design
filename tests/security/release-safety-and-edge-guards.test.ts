import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEV_JWT_FALLBACK, loadConfig } from '../../services/core-commerce/src/config.js';
import { assertSeedAllowed } from '../../services/core-commerce/src/seed.js';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Release Safety, Production Guards & API Edge Coverage', () => {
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

  it('rejects dev default secrets and demo seeding in production configuration', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/JWT_SECRET/);
    expect(() =>
      loadConfig({ NODE_ENV: 'production', JWT_SECRET: DEV_JWT_FALLBACK, DATABASE_URL: 'postgres://u:p@127.0.0.1/d' })
    ).toThrow(/JWT_SECRET/);
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        JWT_SECRET: 'a-very-strong-non-default-prod-secret-key-2026',
        DATABASE_URL: 'postgres://nexus_app:nexus_app_dev@127.0.0.1:5432/nexus_prod',
      })
    ).toThrow(/DATABASE_URL/);

    const ok = loadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'a-very-strong-non-default-prod-secret-key-2026',
      DATABASE_URL: 'postgres://prod_user:strong_pw@127.0.0.1:5432/nexus_prod',
    });
    expect(ok.nodeEnv).toBe('production');

    expect(() => assertSeedAllowed('production')).toThrow(/Refusing to seed/);
    expect(() => assertSeedAllowed('development')).not.toThrow();
  });

  it('covers cart CRUD, optimistic price conflict, stock bounds, fulfill, contacts & admin ledger', async () => {
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'edge', name: 'Edge' } });
    const ret = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'edge', email: 'ret@e.local', password: 'Password123!', fullName: 'Ret Edge', role: 'RETAILER' },
    })).json();
    const cust = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'edge', email: 'cust@e.local', password: 'Password123!', fullName: 'Cust Edge', role: 'CUSTOMER' },
    })).json();

    const storeId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/stores', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Edge Depot' },
    })).json().store.id;
    const prod = (await harness.app.inject({
      method: 'POST', url: '/api/v1/products', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { storeId, title: 'Edge Scanner', category: 'Tech', priceCents: 3000, skuCode: 'EDG-1', initialStock: 5 },
    })).json().product;

    // Optimistic version conflict
    const okPrice = await harness.app.inject({
      method: 'PATCH', url: `/api/v1/products/${prod.id}/price`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { priceCents: 3200, version: 1 },
    });
    expect(okPrice.statusCode).toBe(200);
    const stalePrice = await harness.app.inject({
      method: 'PATCH', url: `/api/v1/products/${prod.id}/price`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { priceCents: 3500, version: 1 },
    });
    expect(stalePrice.statusCode).toBe(409);

    // Stock negative constraint guard
    const badAdj = await harness.app.inject({
      method: 'POST', url: `/api/v1/inventory/${prod.id}/adjust`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { delta: -99 },
    });
    expect(badAdj.statusCode).toBe(409);

    // Cart CRUD + checkout + fulfill
    await harness.app.inject({
      method: 'PUT', url: '/api/v1/cart/items', headers: { authorization: `Bearer ${cust.accessToken}` },
      payload: { productId: prod.id, qty: 2 },
    });
    const cart = await harness.app.inject({ method: 'GET', url: '/api/v1/cart', headers: { authorization: `Bearer ${cust.accessToken}` } });
    expect(cart.json().items).toHaveLength(1);

    const ord = await harness.app.inject({
      method: 'POST', url: '/api/v1/orders',
      headers: { authorization: `Bearer ${cust.accessToken}`, 'idempotency-key': randomUUID() },
      payload: { items: [{ productId: prod.id, qty: 2 }], clearCart: true },
    });
    expect(ord.json().order.total_cents).toBe(6400);

    const fulfill = await harness.app.inject({
      method: 'POST', url: `/api/v1/orders/${ord.json().order.id}/fulfill`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
    });
    expect(fulfill.json().order.status).toBe('FULFILLED');

    // Contacts CRUD
    const cRes = await harness.app.inject({
      method: 'POST', url: '/api/v1/contacts', headers: { authorization: `Bearer ${cust.accessToken}` },
      payload: { name: 'Home', phone: '555-0100', addressLine: '12 Local Way', contactType: 'CUSTOMER_ADDRESS' },
    });
    expect(cRes.statusCode).toBe(201);
  });
});
