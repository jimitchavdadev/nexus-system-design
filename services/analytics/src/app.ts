import Fastify from 'fastify';
import { SchemaRegistry, mapReduce } from './batch/mapreduce.js';
import { TumblingWindowProcessor } from './stream/window-engine.js';

export function buildAnalyticsApp() {
  const app = Fastify({ logger: false });
  const processor = new TumblingWindowProcessor(60_000, 1000);
  const registry = new SchemaRegistry();
  registry.register('OrderConfirmed', 1, ['orderId', 'totalCents']);

  app.get('/health', async () => ({ status: 'ok', service: 'analytics' }));

  app.post('/api/v1/analytics/ingest', async (req) => {
    const body = req.body as { eventTimeMs: number; tenantId: string; amountCents: number };
    const status = processor.ingest(body);
    return { status, watermarkMs: processor.watermarkMs };
  });

  app.get('/api/v1/analytics/windows', async (req) => {
    const { tenantId = 'default' } = req.query as { tenantId?: string };
    return { windows: processor.getWindows(tenantId), lateCount: processor.lateEvents.length };
  });

  app.post('/api/v1/analytics/mapreduce', async (req) => {
    const body = req.body as { orders: Array<{ category: string; amountCents: number }> };
    const totals = mapReduce(
      body.orders,
      (o) => [[o.category, o.amountCents]],
      (_k, vals) => vals.reduce((a, b) => a + b, 0)
    );
    return { totals, lineage: registry.getLineage() };
  });

  return { app, processor, registry };
}
