export class KvCacheSimulator {
  private blocks = new Map<string, number>();

  constructor(private readonly maxBlocks: number) {}

  usedBlocks(): number {
    let sum = 0;
    for (const v of this.blocks.values()) sum += v;
    return sum;
  }

  allocate(reqId: string, tokens: number, blockSize = 16): boolean {
    const needed = Math.ceil(tokens / blockSize);
    if (this.usedBlocks() + needed > this.maxBlocks) return false;
    this.blocks.set(reqId, (this.blocks.get(reqId) ?? 0) + needed);
    return true;
  }

  release(reqId: string): void {
    this.blocks.delete(reqId);
  }
}

export function simulateContinuousBatching(
  requests: Array<{ id: string; decodeSteps: number }>,
  maxBatchSize: number
): { staticSteps: number; continuousSteps: number } {
  // Static batching waits for slowest request in each fixed batch
  let staticSteps = 0;
  for (let i = 0; i < requests.length; i += maxBatchSize) {
    const batch = requests.slice(i, i + maxBatchSize);
    staticSteps += Math.max(...batch.map((r) => r.decodeSteps));
  }

  // Continuous batching refills freed slots every step
  const queue = requests.map((r) => ({ ...r }));
  let active: Array<{ id: string; decodeSteps: number }> = [];
  let continuousSteps = 0;
  while (queue.length > 0 || active.length > 0) {
    while (active.length < maxBatchSize && queue.length > 0) {
      active.push(queue.shift()!);
    }
    continuousSteps += 1;
    active = active
      .map((r) => ({ ...r, decodeSteps: r.decodeSteps - 1 }))
      .filter((r) => r.decodeSteps > 0);
  }
  return { staticSteps, continuousSteps };
}

export function ringAllReduce(workerGradients: number[][]): number[][] {
  const n = workerGradients.length;
  const dims = workerGradients[0]!.length;
  const reduced = new Array<number>(dims).fill(0);
  for (const g of workerGradients) {
    for (let d = 0; d < dims; d += 1) reduced[d] = reduced[d]! + g[d]!;
  }
  return Array.from({ length: n }, () => [...reduced]);
}
