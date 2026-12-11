import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';

interface ObsSummary {
  metrics: {
    requestsTotal: number;
    errorsTotal: number;
    avgLatencyMs: number;
    p50LatencyMs: number;
    p95LatencyMs: number;
    p99LatencyMs: number;
  };
  slo: {
    sliAvailabilityPct: number;
    targetAvailabilityPct: number;
    errorBudgetRemainingRequests: number;
    burnRate: number;
    status: string;
  };
  circuitBreakerState: string;
  recentTraces: Array<{ traceId: string; operation: string; durationMs: number; tags: Record<string, unknown> }>;
}

export function ObservabilityView() {
  const [data, setData] = useState<ObsSummary | null>(null);
  const [prom, setProm] = useState('');

  async function refresh() {
    const [summary, metricsTxt] = await Promise.all([
      apiFetch<ObsSummary>('/api/v1/observability/summary'),
      fetch('/metrics').then((r) => r.text()),
    ]);
    setData(summary);
    setProm(metricsTxt);
  }

  useEffect(() => {
    refresh().catch(() => undefined);
  }, []);

  if (!data) return <p className="text-xs text-slate-400">Loading telemetry...</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-white">Unified Observability & SLO Burn</h2>
        <button onClick={refresh} className="rounded bg-slate-800 px-3 py-1 text-xs hover:bg-slate-700">Refresh</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">SLI Availability</p>
          <p className="mt-1 text-lg font-semibold text-emerald-400">{data.slo.sliAvailabilityPct}%</p>
          <p className="text-[11px] text-slate-500">SLO Target: {data.slo.targetAvailabilityPct}% ({data.slo.status})</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">P50 / P95 / P99</p>
          <p className="mt-1 text-sm font-mono text-cyan-300">
            {data.metrics.p50LatencyMs} / {data.metrics.p95LatencyMs} / {data.metrics.p99LatencyMs} ms
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Burn Rate</p>
          <p className="mt-1 text-lg font-semibold text-amber-300">{data.slo.burnRate}x</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Payment Breaker</p>
          <p className="mt-1 text-lg font-semibold text-white">{data.circuitBreakerState}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-2 font-semibold text-white">Recent Distributed Trace Spans</h3>
          <div className="max-h-64 space-y-1.5 overflow-auto text-xs">
            {data.recentTraces.map((t, i) => (
              <div key={i} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-2.5 py-1.5">
                <span className="font-mono text-cyan-300">{t.operation}</span>
                <span className="text-slate-400">{t.durationMs} ms · {t.traceId.slice(0, 10)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-2 font-semibold text-white">Prometheus Exposition (`/metrics`)</h3>
          <pre className="max-h-64 overflow-auto rounded bg-slate-950 p-3 font-mono text-[11px] text-emerald-300">
            {prom}
          </pre>
        </div>
      </div>
    </div>
  );
}
