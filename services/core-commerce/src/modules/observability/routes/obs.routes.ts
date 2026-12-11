import {
  computeSloReport,
  generatePostmortem,
  type InMemoryTracer,
  type MetricsRegistry,
} from '@nexus/observability';
import {
  BulkheadLimiter,
  ChaosFaultRegistry,
  CircuitBreaker,
  retryWithJitter,
  type FaultRule,
} from '@nexus/resilience';
import type { FastifyInstance } from 'fastify';

export function registerObservabilityRoutes(
  app: FastifyInstance,
  deps: {
    metrics: MetricsRegistry;
    tracer: InMemoryTracer;
    chaos: ChaosFaultRegistry;
  }
): void {
  const paymentBreaker = new CircuitBreaker(3, 2000);
  const bulkhead = new BulkheadLimiter(25);

  app.get('/metrics', async (_req, reply) => {
    reply.header('Content-Type', 'text/plain; version=0.0.4');
    return deps.metrics.toPrometheus('core-commerce');
  });

  app.get('/api/v1/observability/summary', async () => {
    const snap = deps.metrics.snapshot();
    const slo = computeSloReport({
      targetAvailabilityPct: 99.9,
      totalRequests: snap.requestsTotal,
      failedRequests: snap.errorsTotal,
      windowMinutes: 60,
    });
    return {
      metrics: snap,
      slo,
      circuitBreakerState: paymentBreaker.currentState(),
      bulkheadInFlight: bulkhead.inFlight(),
      faults: deps.chaos.listFaults(),
      recentTraces: deps.tracer.recent(20),
    };
  });

  app.post('/api/v1/observability/postmortem', async (req) => {
    const body = req.body as Parameters<typeof generatePostmortem>[0];
    return { postmortem: generatePostmortem(body) };
  });

  app.post('/api/v1/chaos/faults', async (req) => {
    const rule = req.body as FaultRule;
    deps.chaos.setFault(rule);
    return { faults: deps.chaos.listFaults() };
  });

  app.delete('/api/v1/chaos/faults/:target', async (req) => {
    const { target } = req.params as { target: string };
    deps.chaos.clearFault(target);
    return { faults: deps.chaos.listFaults() };
  });

  app.post('/api/v1/chaos/probe/:target', async (req, reply) => {
    const { target } = req.params as { target: string };
    try {
      const value = await bulkhead.execute(() =>
        paymentBreaker.execute(() =>
          retryWithJitter(async () => {
            await deps.chaos.maybeInject(target);
            return { ok: true, target, breaker: paymentBreaker.currentState() };
          }, 1, 5)
        )
      );
      return value;
    } catch (err) {
      return reply.status(503).send({
        degraded: true,
        breakerState: paymentBreaker.currentState(),
        reason: (err as Error).message,
      });
    }
  });
}
