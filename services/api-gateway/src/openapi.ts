export const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'NEXUS Local Commerce & Logistics API',
    version: '2.0.0',
    description: 'Versioned REST, GraphQL BFF, and Idempotent Commerce Gateway.',
  },
  paths: {
    '/api/v1/auth/login': { post: { summary: 'Authenticate user and issue JWT + refresh token' } },
    '/api/v1/products': { get: { summary: 'List active products (v1)' } },
    '/api/v2/products': { get: { summary: 'List active products with cache-aside & availability metadata (v2)' } },
    '/api/v1/orders': { post: { summary: 'Create idempotent order (requires Idempotency-Key)' } },
    '/api/v1/search': { get: { summary: 'BM25 + Fuzzy + Vector hybrid product search' } },
    '/graphql': { post: { summary: 'BFF GraphQL aggregation endpoint' } },
  },
};
