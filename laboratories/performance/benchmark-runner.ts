export function amdahlsSpeedup(parallelFraction: number, processors: number): number {
  const s = 1 - parallelFraction;
  return Number((1 / (s + parallelFraction / processors)).toFixed(3));
}

export function littlesLawConcurrency(arrivalRps: number, avgLatencySec: number): number {
  return Number((arrivalRps * avgLatencySec).toFixed(2));
}

export interface BenchmarkSummary {
  totalRequests: number;
  succeeded: number;
  failed: number;
  durationMs: number;
  rps: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

export async function runConcurrentLoad(
  concurrency: number,
  totalRequests: number,
  worker: (index: number) => Promise<boolean>
): Promise<BenchmarkSummary> {
  const latencies: number[] = [];
  let succeeded = 0;
  let failed = 0;
  let nextIdx = 0;
  const startAll = performance.now();

  async function runWorker() {
    while (true) {
      const idx = nextIdx;
      nextIdx += 1;
      if (idx >= totalRequests) return;
      const t0 = performance.now();
      const ok = await worker(idx).catch(() => false);
      latencies.push(performance.now() - t0);
      if (ok) succeeded += 1;
      else failed += 1;
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
  const durationMs = Math.max(1, performance.now() - startAll);
  latencies.sort((a, b) => a - b);
  const pick = (p: number) =>
    Number((latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] ?? 0).toFixed(2));

  return {
    totalRequests,
    succeeded,
    failed,
    durationMs: Number(durationMs.toFixed(2)),
    rps: Number(((totalRequests / durationMs) * 1000).toFixed(2)),
    p50Ms: pick(0.5),
    p95Ms: pick(0.95),
    p99Ms: pick(0.99),
  };
}
