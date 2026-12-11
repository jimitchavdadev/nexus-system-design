import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { amdahlsSpeedup, littlesLawConcurrency, runConcurrentLoad } from '../../laboratories/performance/benchmark-runner.js';
import { computeSloReport, generatePostmortem } from '../../packages/observability/src/index.js';
import { simulateTrafficSpike } from '../../simulations/traffic/spike-simulator.js';
import { createTestHarness } from '../helpers/test-env.js';

describe('Phase 4 Chaos, Reliability, Performance & Observability (Scenarios 5 & 7)', () => {
  let harness: ReturnType<typeof createTestHarness>;

  beforeAll(() => {
    harness = createTestHarness();
  });

  afterAll(async () => {
    await harness.app.close();
  });

  it('trips circuit breaker on Scenario 5 service kill and recovers when healed', async () => {
    await harness.app.inject({
      method: 'POST',
      url: '/api/v1/chaos/faults',
      payload: { target: 'payment', delayMs: 0, errorRate: 1, killed: true },
    });

    // 3 failures open the circuit breaker
    for (let i = 0; i < 3; i += 1) {
      const r = await harness.app.inject({ method: 'POST', url: '/api/v1/chaos/probe/payment' });
      expect(r.statusCode).toBe(503);
    }

    const openRes = await harness.app.inject({ method: 'POST', url: '/api/v1/chaos/probe/payment' });
    expect(openRes.json().breakerState).toBe('OPEN');
    expect(openRes.json().reason).toBe('CIRCUIT_OPEN');

    await harness.app.inject({ method: 'DELETE', url: '/api/v1/chaos/faults/payment' });
    await new Promise((r) => setTimeout(r, 2050));

    const recovered = await harness.app.inject({ method: 'POST', url: '/api/v1/chaos/probe/payment' });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.json().ok).toBe(true);

    const summary = await harness.app.inject({ method: 'GET', url: '/api/v1/observability/summary' });
    expect(summary.json().circuitBreakerState).toBe('CLOSED');
  });

  it('handles Scenario 7 traffic spike via rate limit + bulkhead shedding and exposes Prometheus/SLO/Postmortem', async () => {
    const spike = await simulateTrafficSpike(40, 12, 4);
    expect(spike.rateLimited).toBe(16);
    expect(spike.accepted).toBe(4);
    expect(spike.shedByBulkhead).toBe(20);
    expect(spike.accepted + spike.shedByBulkhead + spike.rateLimited).toBe(40);

    const bench = await runConcurrentLoad(8, 24, async () => {
      const r = await harness.app.inject({ method: 'GET', url: '/health' });
      return r.statusCode === 200;
    });
    expect(bench.succeeded).toBe(24);
    expect(bench.p95Ms).toBeLessThan(200);

    const prom = await harness.app.inject({ method: 'GET', url: '/metrics' });
    expect(prom.statusCode).toBe(200);
    expect(prom.payload).toContain('nexus_http_requests_total');

    const slo = computeSloReport({ targetAvailabilityPct: 99.9, totalRequests: 1000, failedRequests: 5, windowMinutes: 60 });
    expect(slo.status).toBe('EXHAUSTED');
    const pm = generatePostmortem({
      id: 'INC-1', title: 'Payment outage', startedAt: '2026-12-11T10:00:00Z',
      detectedAt: '2026-12-11T10:00:30Z', resolvedAt: '2026-12-11T10:02:00Z',
      rootCause: 'Injected fault', impactedRequests: 12, mitigation: 'Circuit breaker isolated failure',
    });
    expect(pm.mttdSeconds).toBe(30);
    expect(pm.mttrSeconds).toBe(90);
    expect(amdahlsSpeedup(0.8, 4)).toBe(2.5);
    expect(littlesLawConcurrency(100, 0.05)).toBe(5);
  });
});
