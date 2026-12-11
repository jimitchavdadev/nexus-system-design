export class BulkheadLimiter {
  private active = 0;

  constructor(private readonly maxConcurrent: number) {}

  inFlight(): number {
    return this.active;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      throw new Error('BULKHEAD_REJECTED');
    }
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
    }
  }
}

export interface FaultRule {
  target: string;
  delayMs: number;
  errorRate: number; // 0..1
  killed: boolean;
}

export class ChaosFaultRegistry {
  private rules = new Map<string, FaultRule>();

  setFault(rule: FaultRule): void {
    this.rules.set(rule.target, rule);
  }

  clearFault(target: string): void {
    this.rules.delete(target);
  }

  listFaults(): FaultRule[] {
    return [...this.rules.values()];
  }

  async maybeInject(target: string): Promise<void> {
    const r = this.rules.get(target);
    if (!r) return;
    if (r.killed) throw new Error(`CHAOS_SERVICE_KILLED:${target}`);
    if (r.delayMs > 0) await new Promise((res) => setTimeout(res, r.delayMs));
    if (r.errorRate > 0 && Math.random() < r.errorRate) {
      throw new Error(`CHAOS_INJECTED_ERROR:${target}`);
    }
  }
}
