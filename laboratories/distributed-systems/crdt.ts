export class GCounter {
  private counts = new Map<string, number>();

  increment(nodeId: string, delta = 1): void {
    this.counts.set(nodeId, (this.counts.get(nodeId) ?? 0) + delta);
  }

  value(): number {
    let total = 0;
    for (const v of this.counts.values()) total += v;
    return total;
  }

  merge(other: GCounter): void {
    for (const [k, v] of other.counts) {
      this.counts.set(k, Math.max(this.counts.get(k) ?? 0, v));
    }
  }
}

export class PNCounter {
  private pos = new GCounter();
  private neg = new GCounter();

  increment(nodeId: string, delta = 1): void { this.pos.increment(nodeId, delta); }
  decrement(nodeId: string, delta = 1): void { this.neg.increment(nodeId, delta); }
  value(): number { return this.pos.value() - this.neg.value(); }

  merge(other: PNCounter): void {
    this.pos.merge(other.pos);
    this.neg.merge(other.neg);
  }
}

export class ORSet<T extends string> {
  private adds = new Map<T, Set<string>>();
  private removes = new Map<T, Set<string>>();

  add(item: T, tag: string): void {
    if (!this.adds.has(item)) this.adds.set(item, new Set());
    this.adds.get(item)!.add(tag);
  }

  remove(item: T): void {
    const tags = this.adds.get(item);
    if (!tags) return;
    if (!this.removes.has(item)) this.removes.set(item, new Set());
    for (const t of tags) this.removes.get(item)!.add(t);
  }

  values(): T[] {
    const out: T[] = [];
    for (const [item, addTags] of this.adds) {
      const remTags = this.removes.get(item);
      for (const t of addTags) {
        if (!remTags?.has(t)) { out.push(item); break; }
      }
    }
    return out.sort();
  }

  merge(other: ORSet<T>): void {
    for (const [k, tags] of other.adds) {
      if (!this.adds.has(k)) this.adds.set(k, new Set());
      for (const t of tags) this.adds.get(k)!.add(t);
    }
    for (const [k, tags] of other.removes) {
      if (!this.removes.has(k)) this.removes.set(k, new Set());
      for (const t of tags) this.removes.get(k)!.add(t);
    }
  }
}

export class LWWRegister<T> {
  constructor(public value: T, public ts = 0, public nodeId = '') {}

  set(value: T, ts: number, nodeId: string): void {
    if (ts > this.ts || (ts === this.ts && nodeId > this.nodeId)) {
      this.value = value;
      this.ts = ts;
      this.nodeId = nodeId;
    }
  }

  merge(other: LWWRegister<T>): void {
    this.set(other.value, other.ts, other.nodeId);
  }
}
