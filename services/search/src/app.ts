import Fastify from 'fastify';
import { SearchEngine, type SearchDocument } from './engine/bm25.js';

export function buildSearchApp() {
  const app = Fastify({ logger: false });
  const engine = new SearchEngine();

  app.get('/health', async () => ({ status: 'ok', service: 'search' }));

  app.post('/internal/index', async (req) => {
    const doc = req.body as SearchDocument;
    engine.index(doc);
    return { indexed: doc.id };
  });

  app.get('/api/v1/search', async (req) => {
    const q = req.query as {
      tenantId?: string;
      q?: string;
      category?: string;
      maxPriceCents?: string;
    };
    return {
      items: engine.search({
        tenantId: q.tenantId ?? 'default',
        query: q.q ?? '',
        category: q.category,
        maxPriceCents: q.maxPriceCents ? Number(q.maxPriceCents) : undefined,
      }),
    };
  });

  app.get('/api/v1/search/autocomplete', async (req) => {
    const q = req.query as { prefix?: string };
    return { suggestions: engine.autocomplete(q.prefix ?? '') };
  });

  return { app, engine };
}
