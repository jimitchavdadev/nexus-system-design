export class SwimMembership {
  public members = new Map<string, { state: 'ALIVE' | 'SUSPECT' | 'DEAD'; incarnation: number }>();

  join(id: string): void {
    this.members.set(id, { state: 'ALIVE', incarnation: 1 });
  }

  markSuspect(id: string): void {
    const m = this.members.get(id);
    if (m && m.state === 'ALIVE') m.state = 'SUSPECT';
  }

  refute(id: string): void {
    const m = this.members.get(id);
    if (m) { m.state = 'ALIVE'; m.incarnation += 1; }
  }

  confirmDead(id: string): void {
    const m = this.members.get(id);
    if (m) m.state = 'DEAD';
  }
}

export function chandyLamportSnapshot(
  balances: Record<string, number>,
  inFlightChannels: Array<{ from: string; to: string; amount: number }>
) {
  const recordedNodes = { ...balances };
  const total =
    Object.values(recordedNodes).reduce((s, n) => s + n, 0) +
    inFlightChannels.reduce((s, c) => s + c.amount, 0);
  return { recordedNodes, inFlightChannels, invariantTotal: total };
}

export function detectDeadlockCycle(waitForEdges: Array<[string, string]>): string[] | null {
  const adj = new Map<string, string[]>();
  for (const [u, v] of waitForEdges) {
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u)!.push(v);
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function dfs(node: string, path: string[]): string[] | null {
    if (visiting.has(node)) return path.slice(path.indexOf(node));
    if (visited.has(node)) return null;
    visiting.add(node);
    path.push(node);
    for (const nxt of adj.get(node) ?? []) {
      const cyc = dfs(nxt, path);
      if (cyc) return cyc;
    }
    path.pop();
    visiting.delete(node);
    visited.add(node);
    return null;
  }

  for (const node of adj.keys()) {
    const cyc = dfs(node, []);
    if (cyc) return cyc;
  }
  return null;
}

export class WorkStealingPool {
  private queues: Array<string[]>;
  constructor(workers: number) { this.queues = Array.from({ length: workers }, () => []); }
  push(workerIdx: number, task: string): void { this.queues[workerIdx]!.push(task); }
  popOrSteal(workerIdx: number): string | undefined {
    const own = this.queues[workerIdx]!.pop();
    if (own) return own;
    for (let i = 0; i < this.queues.length; i += 1) {
      if (i !== workerIdx && this.queues[i]!.length > 0) return this.queues[i]!.shift();
    }
    return undefined;
  }
}
