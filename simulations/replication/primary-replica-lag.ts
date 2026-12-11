export class ReplicatedStoreSim {
  private primary = new Map<string, { val: unknown; seq: number }>();
  private replica = new Map<string, { val: unknown; seq: number }>();
  private wal: Array<{ seq: number; key: string; val: unknown; visibleAt: number }> = [];
  private seq = 0;

  write(key: string, val: unknown, now = Date.now(), replicationLagMs = 100): number {
    this.seq += 1;
    this.primary.set(key, { val, seq: this.seq });
    this.wal.push({ seq: this.seq, key, val, visibleAt: now + replicationLagMs });
    return this.seq;
  }

  tickReplica(now = Date.now()): void {
    const remaining = [];
    for (const entry of this.wal) {
      if (entry.visibleAt <= now) {
        this.replica.set(entry.key, { val: entry.val, seq: entry.seq });
      } else {
        remaining.push(entry);
      }
    }
    this.wal = remaining;
  }

  readReplica(key: string): unknown {
    return this.replica.get(key)?.val;
  }

  readYourWrites(key: string, minSeq: number): unknown {
    const rep = this.replica.get(key);
    if (rep && rep.seq >= minSeq) return rep.val;
    return this.primary.get(key)?.val;
  }
}
