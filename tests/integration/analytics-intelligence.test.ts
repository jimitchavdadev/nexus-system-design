import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ActorSystem, DurableWorkflowEngine } from '../../laboratories/ai-infrastructure/actor-durable.js';
import {
  KvCacheSimulator,
  ringAllReduce,
  simulateContinuousBatching,
} from '../../laboratories/ai-infrastructure/simulators.js';
import { buildAnalyticsApp } from '../../services/analytics/src/app.js';
import { SchemaRegistry, validateQuality } from '../../services/analytics/src/batch/mapreduce.js';
import { buildIntelligenceApp } from '../../services/intelligence/src/app.js';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Phase 7 Data Infrastructure, Streaming, Local RAG & AI Simulators (Scenarios 8 & 10)', () => {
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

  it('executes Scenarios 8 & 10 end-to-end against PostgreSQL and local deterministic RAG', async () => {
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'p7', name: 'P7' } });
    const ret = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'p7', email: 'ret@p7.local', password: 'Password123!', fullName: 'Ret Seven', role: 'RETAILER' },
    })).json();
    const cust = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'p7', email: 'cust@p7.local', password: 'Password123!', fullName: 'Cust Seven', role: 'CUSTOMER' },
    })).json();

    const storeId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/stores', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Depot' },
    })).json().store.id;
    const prodId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/products', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { storeId, title: 'Thermal Label Roll', category: 'Sup', priceCents: 2500, skuCode: 'LBL-1', initialStock: 3 },
    })).json().product.id;

    await harness.app.inject({
      method: 'POST', url: '/api/v1/orders',
      headers: { authorization: `Bearer ${cust.accessToken}`, 'idempotency-key': randomUUID() },
      payload: { items: [{ productId: prodId, qty: 1 }] },
    });

    const summary = await harness.app.inject({
      method: 'GET', url: '/api/v1/analytics/summary',
      headers: { authorization: `Bearer ${ret.accessToken}` },
    });
    expect(summary.json().kpis.confirmedGmvCents).toBe(2500);
    expect(summary.json().lowStockRisks[0].sku_code).toBe('LBL-1');

    const aiRes = await harness.app.inject({
      method: 'POST', url: '/api/v1/intelligence/ask',
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { question: 'Which products are likely to run out of stock this week?' },
    });
    expect(aiRes.json().mode).toBe('DETERMINISTIC_LOCAL_ENGINE');
    expect(aiRes.json().answer).toContain('LBL-1');
  });

  it('processes stream windows/watermarks, MapReduce, RAG access control, and AI infra simulators', async () => {
    const { app: analyticsApp } = buildAnalyticsApp();
    await analyticsApp.inject({ method: 'POST', url: '/api/v1/analytics/ingest', payload: { eventTimeMs: 10_000, tenantId: 't1', amountCents: 500 } });
    const late = await analyticsApp.inject({ method: 'POST', url: '/api/v1/analytics/ingest', payload: { eventTimeMs: 500, tenantId: 't1', amountCents: 100 } });
    expect(late.json().status).toBe('LATE_DROPPED');

    const mr = await analyticsApp.inject({
      method: 'POST', url: '/api/v1/analytics/mapreduce',
      payload: { orders: [{ category: 'Tech', amountCents: 1000 }, { category: 'Tech', amountCents: 500 }] },
    });
    expect(mr.json().totals.Tech).toBe(1500);
    await analyticsApp.close();

    const reg = new SchemaRegistry();
    reg.register('Ord', 1, ['id', 'amount']);
    expect(reg.register('Ord', 2, ['id', 'amount', 'currency']).compatible).toBe(true);
    expect(reg.register('Ord', 3, ['id']).compatible).toBe(false);
    expect(validateQuality([{ id: '1' }, { id: '' }], ['id'])).toEqual({ valid: 1, invalid: 1 });

    const { app: intelApp } = buildIntelligenceApp();
    await intelApp.inject({
      method: 'POST', url: '/internal/rag/upsert',
      payload: { id: 'd1', tenantId: 't1', allowedRoles: ['ADMIN'], title: 'Admin Secret Margin', text: 'Margin policy 22%' },
    });
    const custRag = await intelApp.inject({
      method: 'POST', url: '/api/v1/intelligence/rag-query',
      payload: { tenantId: 't1', role: 'CUSTOMER', query: 'Margin policy' },
    });
    expect(custRag.json().citations).toHaveLength(0);
    await intelApp.close();

    const kv = new KvCacheSimulator(4);
    expect(kv.allocate('r1', 32, 16)).toBe(true);
    expect(kv.allocate('r2', 48, 16)).toBe(false);
    const batch = simulateContinuousBatching(
      [{ id: 'a', decodeSteps: 1 }, { id: 'b', decodeSteps: 5 }, { id: 'c', decodeSteps: 2 }],
      2
    );
    expect(batch.continuousSteps).toBeLessThan(batch.staticSteps);
    expect(ringAllReduce([[1, 2], [3, 4]])).toEqual([[4, 6], [4, 6]]);

    const actors = new ActorSystem();
    let sum = 0;
    actors.spawn('ledger', (m) => { sum += Number(m.payload); });
    actors.send('ledger', { type: 'ADD', payload: 10 });
    expect(await actors.drainAll()).toBe(1);
    expect(sum).toBe(10);

    const wf = new DurableWorkflowEngine();
    expect((await wf.step('w1', 's1', () => 42)).replayed).toBe(false);
    expect((await wf.step('w1', 's1', () => 99)).replayed).toBe(true);
  });
});
