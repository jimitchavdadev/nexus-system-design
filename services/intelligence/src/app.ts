import Fastify from 'fastify';
import { LocalVectorRag } from './rag/local-rag.js';

export function buildIntelligenceApp() {
  const app = Fastify({ logger: false });
  const rag = new LocalVectorRag();

  app.get('/health', async () => ({
    status: 'ok',
    service: 'intelligence',
    mode: process.env.OLLAMA_URL ? 'OPTIONAL_LOCAL_LLM' : 'DETERMINISTIC_LOCAL_ENGINE',
  }));

  app.post('/internal/rag/upsert', async (req) => {
    const body = req.body as { id: string; tenantId: string; allowedRoles: string[]; title: string; text: string };
    rag.upsert(body);
    return { indexed: body.id };
  });

  app.post('/api/v1/intelligence/rag-query', async (req) => {
    const body = req.body as { tenantId: string; role: string; query: string };
    const matches = rag.retrieve(body.tenantId, body.role, body.query, 4);
    return {
      mode: 'DETERMINISTIC_LOCAL_ENGINE',
      citations: matches.map((m) => ({ id: m.chunk.id, title: m.chunk.title, score: m.score, text: m.chunk.text })),
    };
  });

  return { app, rag };
}
