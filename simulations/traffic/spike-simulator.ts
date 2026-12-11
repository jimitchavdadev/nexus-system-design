import { BulkheadLimiter, TokenBucketLimiter } from '@nexus/resilience';

export interface SpikeResult {
  accepted: number;
  rateLimited: number;
  shedByBulkhead: number;
}

export async function simulateTrafficSpike(
  burstSize: number,
  rateCapacity: number,
  bulkheadCap: number
): Promise<SpikeResult> {
  const limiter = new TokenBucketLimiter(rateCapacity, 1);
  const bulkhead = new BulkheadLimiter(bulkheadCap);
  let accepted = 0;
  let rateLimited = 0;
  let shedByBulkhead = 0;

  await Promise.all(
    Array.from({ length: burstSize }, async (_, i) => {
      if (!limiter.consume(`client-${i % 2}`).allowed) {
        rateLimited += 1;
        return;
      }
      try {
        await bulkhead.execute(async () => {
          await new Promise((r) => setTimeout(r, 10));
          accepted += 1;
        });
      } catch {
        shedByBulkhead += 1;
      }
    })
  );

  return { accepted, rateLimited, shedByBulkhead };
}
