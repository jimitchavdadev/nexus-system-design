export interface RedMetrics {
  requestsTotal: number;
  errorsTotal: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p90LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
}

function pct(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Number((sorted[idx] ?? 0).toFixed(2));
}

export class MetricsRegistry {
  private requests = 0;
  private errors = 0;
  private samples: number[] = [];

  record(durationMs: number, statusCode: number): void {
    this.requests += 1;
    if (statusCode >= 500) this.errors += 1;
    this.samples.push(durationMs);
    if (this.samples.length > 1000) this.samples.shift();
  }

  snapshot(): RedMetrics {
    const count = this.samples.length;
    if (count === 0) {
      return {
        requestsTotal: this.requests,
        errorsTotal: this.errors,
        avgLatencyMs: 0,
        p50LatencyMs: 0,
        p90LatencyMs: 0,
        p95LatencyMs: 0,
        p99LatencyMs: 0,
      };
    }
    const sorted = [...this.samples].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, n) => acc + n, 0);
    return {
      requestsTotal: this.requests,
      errorsTotal: this.errors,
      avgLatencyMs: Number((sum / count).toFixed(2)),
      p50LatencyMs: pct(sorted, 0.5),
      p90LatencyMs: pct(sorted, 0.9),
      p95LatencyMs: pct(sorted, 0.95),
      p99LatencyMs: pct(sorted, 0.99),
    };
  }

  toPrometheus(service: string): string {
    const s = this.snapshot();
    return [
      `# TYPE nexus_http_requests_total counter`,
      `nexus_http_requests_total{service="${service}"} ${s.requestsTotal}`,
      `# TYPE nexus_http_errors_total counter`,
      `nexus_http_errors_total{service="${service}"} ${s.errorsTotal}`,
      `# TYPE nexus_http_latency_p95_ms gauge`,
      `nexus_http_latency_p95_ms{service="${service}"} ${s.p95LatencyMs}`,
      `# TYPE nexus_http_latency_p99_ms gauge`,
      `nexus_http_latency_p99_ms{service="${service}"} ${s.p99LatencyMs}`,
    ].join('\n');
  }
}
