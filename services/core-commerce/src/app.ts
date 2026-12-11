import { randomUUID } from 'node:crypto';
import cors from '@fastify/cors';
import { createPool } from '@nexus/db';
import {
  InMemoryTracer,
  MetricsRegistry,
  formatTraceparent,
  logJson,
  newSpanId,
  parseOrCreateTraceparent,
} from '@nexus/observability';
import { ChaosFaultRegistry } from '@nexus/resilience';
import { AppError } from '@nexus/shared-types';
import Fastify from 'fastify';
import type { AppConfig } from './config.js';
import { createAuthGuard } from './middleware/auth.js';
import { registerAnalyticsIntelRoutes } from './modules/analytics-intel/index.js';
import { registerAuditRoutes } from './modules/audit/index.js';
import { registerCartRoutes } from './modules/cart/index.js';
import { registerCatalogRoutes } from './modules/catalog/index.js';
import { registerDeliveryRoutes } from './modules/delivery/index.js';
import { registerAuthRoutes } from './modules/identity/index.js';
import { registerInventoryRoutes } from './modules/inventory/index.js';
import { registerLabRoutes } from './modules/lab/index.js';
import { registerNotificationRoutes } from './modules/notification/index.js';
import { registerObservabilityRoutes } from './modules/observability/index.js';
import { registerOrderRoutes } from './modules/order/index.js';
import { registerOutboxRoutes } from './modules/outbox/index.js';
import { registerPaymentRoutes } from './modules/payment/index.js';
import { registerReviewRoutes } from './modules/reviews/index.js';
import { registerSharingRoutes } from './modules/sharing/index.js';
import { registerWarehouseRoutes } from './modules/warehouse/index.js';

export function buildCoreApp(cfg: AppConfig) {
  const pool = createPool(cfg.databaseUrl, 15);
  const metrics = new MetricsRegistry();
  const tracer = new InMemoryTracer();
  const chaos = new ChaosFaultRegistry();
  const app = Fastify({ logger: false });

  app.register(cors, { origin: true, credentials: true });

  app.addHook('onRequest', async (req, reply) => {
    const cid = (req.headers['x-correlation-id'] as string | undefined) ?? randomUUID();
    const tp = parseOrCreateTraceparent(req.headers.traceparent as string | undefined);
    const spanId = newSpanId();
    req.correlationId = cid;
    reply.header('x-correlation-id', cid);
    reply.header('traceparent', formatTraceparent(tp.traceId, spanId));
    (req as { _trace?: { traceId: string; spanId: string; parentSpanId?: string; startMs: number } })._trace = {
      traceId: tp.traceId,
      spanId,
      parentSpanId: tp.parentSpanId,
      startMs: performance.now(),
    };
  });

  app.addHook('onResponse', async (req, reply) => {
    const tr = (req as { _trace?: { traceId: string; spanId: string; parentSpanId?: string; startMs: number } })._trace;
    const durationMs = Number((performance.now() - (tr?.startMs ?? performance.now())).toFixed(2));
    metrics.record(durationMs, reply.statusCode);
    if (tr && !req.url.startsWith('/api/v1/observability')) {
      tracer.record({
        traceId: tr.traceId,
        spanId: tr.spanId,
        parentSpanId: tr.parentSpanId,
        operation: `${req.method} ${req.url.split('?')[0]}`,
        startMs: tr.startMs,
        durationMs,
        tags: { statusCode: reply.statusCode, correlationId: req.correlationId },
      });
    }
    logJson('info', 'core-commerce', 'http_request', {
      method: req.method,
      url: req.url,
      statusCode: reply.statusCode,
      durationMs,
      correlationId: req.correlationId,
    });
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details },
        correlationId: req.correlationId,
      });
    }
    logJson('error', 'core-commerce', 'unhandled_error', {
      message: (err as Error).message,
      correlationId: req.correlationId,
    });
    return reply.status(500).send({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      correlationId: req.correlationId,
    });
  });

  const requireAuth = createAuthGuard(cfg.jwtSecret);
  const requireRetailerOrAdmin = createAuthGuard(cfg.jwtSecret, ['RETAILER', 'ADMIN']);
  const requireAdmin = createAuthGuard(cfg.jwtSecret, ['ADMIN']);

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok', service: 'core-commerce', metrics: metrics.snapshot() };
  });

  registerAuthRoutes(app, pool, cfg, requireAuth);
  registerCatalogRoutes(app, pool, requireAuth, requireRetailerOrAdmin);
  registerInventoryRoutes(app, pool, requireAuth, requireRetailerOrAdmin);
  registerCartRoutes(app, pool, requireAuth);
  registerOrderRoutes(app, pool, requireAuth, requireRetailerOrAdmin);
  registerPaymentRoutes(app, pool, requireAuth, requireAdmin);
  registerNotificationRoutes(app, pool, requireAuth);
  registerReviewRoutes(app, pool, requireAuth);
  registerSharingRoutes(app, pool, requireAuth);
  registerWarehouseRoutes(app, pool, requireAuth, requireRetailerOrAdmin);
  registerDeliveryRoutes(app, pool, requireAuth, requireRetailerOrAdmin);
  registerOutboxRoutes(app, pool, requireAdmin);
  registerAuditRoutes(app, pool, requireAdmin);
  registerObservabilityRoutes(app, { metrics, tracer, chaos });
  registerLabRoutes(app);
  registerAnalyticsIntelRoutes(app, pool, requireRetailerOrAdmin);

  app.addHook('onClose', async () => {
    await pool.end();
  });

  return { app, pool };
}
