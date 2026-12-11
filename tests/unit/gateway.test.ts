import { describe, expect, it } from 'vitest';
import { buildGatewayApp } from '../../services/api-gateway/src/app.js';

describe('API Gateway (Versioning, Caching, GraphQL BFF, OpenAPI, Rate Limit)', () => {
  it('serves OpenAPI, Deprecation headers, cached v2 products, GraphQL BFF, and 429 rate limits', async () => {
    let upstreamCalls = 0;
    const mockFetch: typeof fetch = async (input) => {
      upstreamCalls += 1;
      const url = String(input);
      if (url.includes('/stores')) {
        return new Response(JSON.stringify({ items: [{ id: 's1', name: 'Main' }] }), { status: 200 });
      }
      return new Response(JSON.stringify({ items: [{ id: 'p1', title: 'Scanner' }] }), { status: 200 });
    };

    const { app } = buildGatewayApp({
      rateLimitCapacity: 4,
      rateLimitPerSec: 0.1,
      fetchFn: mockFetch,
    });

    const spec = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(spec.json().openapi).toBe('3.1.0');

    const leg = await app.inject({ method: 'GET', url: '/api/v1/legacy/products' });
    expect(leg.headers.deprecation).toBe('true');
    expect(leg.headers.sunset).toBeDefined();

    // Two v2 calls result in 1 upstream hit due to cache-aside
    await app.inject({ method: 'GET', url: '/api/v2/products' });
    const v2Second = await app.inject({ method: 'GET', url: '/api/v2/products' });
    expect(v2Second.json().cachedHits).toBeGreaterThanOrEqual(1);
    expect(upstreamCalls).toBe(2);

    const gql = await app.inject({
      method: 'POST',
      url: '/graphql',
      payload: { query: 'query { storefront { products stores } }' },
    });
    expect(gql.json().data.storefront.products).toHaveLength(1);
    expect(gql.json().data.storefront.stores).toHaveLength(1);

    // 5th counted request exceeds bucket capacity 4
    const limited = await app.inject({ method: 'GET', url: '/api/v2/products' });
    expect(limited.statusCode).toBe(429);
    await app.close();
  });
});
