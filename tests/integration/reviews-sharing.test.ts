import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestHarness, resetTestDatabase } from '../helpers/test-env.js';

describe('Reviews, Short Links & Expiring Document Sharing', () => {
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

  it('supports reviews/upvotes, URL shortener, and expiring doc shares', async () => {
    await harness.app.inject({ method: 'POST', url: '/api/v1/tenants', payload: { slug: 'p2', name: 'Phase 2' } });
    const ret = (await harness.app.inject({
      method: 'POST', url: '/api/v1/auth/register',
      payload: { tenantSlug: 'p2', email: 'r@p2.local', password: 'Password123!', fullName: 'Retailer Two', role: 'RETAILER' },
    })).json();
    const storeId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/stores', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { name: 'Depot' },
    })).json().store.id;
    const prodId = (await harness.app.inject({
      method: 'POST', url: '/api/v1/products', headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { storeId, title: 'Tape', category: 'Sup', priceCents: 900, skuCode: 'T-1', initialStock: 10 },
    })).json().product.id;

    const rev = await harness.app.inject({
      method: 'POST', url: `/api/v1/products/${prodId}/reviews`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { rating: 5, body: 'Strong adhesive' },
    });
    expect(rev.statusCode).toBe(201);
    const up = await harness.app.inject({
      method: 'POST', url: `/api/v1/reviews/${rev.json().review.id}/upvote`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
    });
    expect(up.json().review.upvotes).toBe(1);

    const link = (await harness.app.inject({
      method: 'POST', url: '/api/v1/short-links',
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { targetPath: `/products/${prodId}` },
    })).json().link;
    const hit = await harness.app.inject({
      method: 'GET', url: `/api/v1/short-links/${link.code}`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
    });
    expect(hit.json().link.clicks).toBe(1);

    const doc = (await harness.app.inject({
      method: 'POST', url: '/api/v1/docs/share',
      headers: { authorization: `Bearer ${ret.accessToken}` },
      payload: { title: 'INV-001', docType: 'INVOICE', content: 'Total: $9.00', ttlMinutes: 30 },
    })).json().doc;
    const fetchedDoc = await harness.app.inject({
      method: 'GET', url: `/api/v1/docs/share/${doc.id}`,
      headers: { authorization: `Bearer ${ret.accessToken}` },
    });
    expect(fetchedDoc.json().doc.title).toBe('INV-001');
  });
});
