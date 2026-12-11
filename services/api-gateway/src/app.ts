import cors from '@fastify/cors';
import { MemoryCache, SingleflightGroup, cacheAside } from '@nexus/cache';
import { TokenBucketLimiter } from '@nexus/resilience';
import Fastify from 'fastify';
import { executeBffGraphql } from './graphql.js';
import { OPENAPI_SPEC } from './openapi.js';

export interface GatewayOptions {
  coreUrl?: string;
  searchUrl?: string;
  storageUrl?: string;
  rateLimitCapacity?: number;
  rateLimitPerSec?: number;
  fetchFn?: typeof fetch;
}

export function buildGatewayApp(opts: GatewayOptions = {}) {
  const coreUrl = opts.coreUrl ?? 'http://127.0.0.1:8101';
  const fetchImpl = opts.fetchFn ?? fetch;
  const app = Fastify({ logger: false });
  const limiter = new TokenBucketLimiter(opts.rateLimitCapacity ?? 60, opts.rateLimitPerSec ?? 20);
  const productCache = new MemoryCache<unknown>(200, 'LRU');
  const sf = new SingleflightGroup();

  app.register(cors, { origin: true });

  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/health' || req.url === '/openapi.json') return;
    const key = req.headers['x-forwarded-for']?.toString() ?? req.ip ?? 'local';
    const res = limiter.consume(key);
    reply.header('X-RateLimit-Remaining', String(res.remaining));
    if (!res.allowed) {
      reply.header('Retry-After', String(Math.ceil(res.retryAfterMs / 1000)));
      return reply.status(429).send({ error: { code: 'RATE_LIMITED', message: 'Too many requests' } });
    }
  });

  async function fetchCore(path: string, init?: RequestInit) {
    const res = await fetchImpl(`${coreUrl}${path}`, init);
    const body = res.status === 204 ? null : await res.json();
    if (!res.ok) {
      const err = new Error((body as { error?: { message?: string } })?.error?.message ?? 'Upstream error') as Error & {
        statusCode?: number;
        payload?: unknown;
      };
      err.statusCode = res.status;
      err.payload = body;
      throw err;
    }
    return body;
  }

  app.get('/health', async () => ({
    status: 'ok',
    service: 'api-gateway',
    cache: { hits: productCache.hits, misses: productCache.misses, size: productCache.size() },
  }));

  app.get('/openapi.json', async () => OPENAPI_SPEC);

  app.get('/api/v1/legacy/products', async (req, reply) => {
    reply.header('Deprecation', 'true');
    reply.header('Sunset', 'Wed, 31 Dec 2027 23:59:59 GMT');
    return fetchCore('/api/v1/products', { headers: { authorization: req.headers.authorization ?? '' } });
  });

  app.get('/api/v2/products', async (req) => {
    const auth = req.headers.authorization ?? '';
    const cacheKey = `v2:products:${auth.slice(-16)}:${req.url}`;
    const data = (await cacheAside(productCache, sf, cacheKey, 5_000, () =>
      fetchCore(req.url.replace('/api/v2', '/api/v1'), { headers: { authorization: auth } })
    )) as { items: unknown[] };
    return { version: 'v2', cachedHits: productCache.hits, ...data };
  });

  app.post('/graphql', async (req) => {
    const body = req.body as { query: string; variables?: Record<string, unknown> };
    return executeBffGraphql(body.query, body.variables ?? {}, req.headers.authorization, { fetchCore });
  });

  return { app, productCache, limiter };
}
