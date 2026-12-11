export interface DomainEventEnvelope<T = Record<string, unknown>> {
  eventId: string;
  eventType: string;
  schemaVersion: number;
  aggregateType: string;
  aggregateId: string;
  tenantId: string;
  correlationId: string;
  lamportTs: number;
  occurredAt: string;
  payload: T;
}

export class LamportClock {
  private counter = 0;

  tick(): number {
    this.counter += 1;
    return this.counter;
  }

  receive(remoteTs: number): number {
    this.counter = Math.max(this.counter, remoteTs) + 1;
    return this.counter;
  }

  current(): number {
    return this.counter;
  }
}

export class VectorClock {
  private clock = new Map<string, number>();

  constructor(initial: Record<string, number> = {}) {
    for (const [k, v] of Object.entries(initial)) this.clock.set(k, v);
  }

  increment(nodeId: string): Record<string, number> {
    this.clock.set(nodeId, (this.clock.get(nodeId) ?? 0) + 1);
    return this.toJSON();
  }

  merge(nodeId: string, remote: Record<string, number>): Record<string, number> {
    for (const [k, v] of Object.entries(remote)) {
      this.clock.set(k, Math.max(this.clock.get(k) ?? 0, v));
    }
    return this.increment(nodeId);
  }

  static compare(a: Record<string, number>, b: Record<string, number>): 'BEFORE' | 'AFTER' | 'EQUAL' | 'CONCURRENT' {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    let aLess = false;
    let bLess = false;
    for (const k of keys) {
      const av = a[k] ?? 0;
      const bv = b[k] ?? 0;
      if (av < bv) aLess = true;
      if (bv < av) bLess = true;
    }
    if (!aLess && !bLess) return 'EQUAL';
    if (aLess && !bLess) return 'BEFORE';
    if (bLess && !aLess) return 'AFTER';
    return 'CONCURRENT';
  }

  toJSON(): Record<string, number> {
    return Object.fromEntries(this.clock);
  }
}
