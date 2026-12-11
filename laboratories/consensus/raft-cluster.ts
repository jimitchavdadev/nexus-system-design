export type RaftRole = 'FOLLOWER' | 'CANDIDATE' | 'LEADER';

export interface LogEntry {
  term: number;
  command: string;
}

export interface RaftNode {
  id: string;
  role: RaftRole;
  currentTerm: number;
  votedFor: string | null;
  log: LogEntry[];
  commitIndex: number;
  alive: boolean;
}

export class RaftCluster {
  public nodes: RaftNode[];
  private partitionedGroupA = new Set<string>();
  private partitioned = false;

  constructor(nodeIds = ['n1', 'n2', 'n3', 'n4', 'n5']) {
    this.nodes = nodeIds.map((id) => ({
      id, role: 'FOLLOWER', currentTerm: 0, votedFor: null, log: [], commitIndex: -1, alive: true,
    }));
  }

  private canCommunicate(a: string, b: string): boolean {
    if (!this.partitioned) return true;
    return this.partitionedGroupA.has(a) === this.partitionedGroupA.has(b);
  }

  partition(groupA: string[]): void {
    this.partitioned = true;
    this.partitionedGroupA = new Set(groupA);
  }

  healPartition(): void {
    this.partitioned = false;
    this.partitionedGroupA.clear();
  }

  killNode(id: string): void {
    const n = this.nodes.find((x) => x.id === id);
    if (n) { n.alive = false; n.role = 'FOLLOWER'; }
  }

  restartNode(id: string): void {
    const n = this.nodes.find((x) => x.id === id);
    if (n) { n.alive = true; n.role = 'FOLLOWER'; }
  }

  electLeader(candidateId: string): boolean {
    const cand = this.nodes.find((n) => n.id === candidateId);
    if (!cand || !cand.alive) return false;
    cand.currentTerm += 1;
    cand.role = 'CANDIDATE';
    cand.votedFor = cand.id;
    let votes = 1;
    const candLastTerm = cand.log[cand.log.length - 1]?.term ?? 0;

    for (const peer of this.nodes) {
      if (peer.id === cand.id || !peer.alive || !this.canCommunicate(cand.id, peer.id)) continue;
      if (peer.currentTerm < cand.currentTerm) {
        peer.currentTerm = cand.currentTerm;
        peer.role = 'FOLLOWER';
        peer.votedFor = null;
      }
      const peerLastTerm = peer.log[peer.log.length - 1]?.term ?? 0;
      const logOk = candLastTerm > peerLastTerm || (candLastTerm === peerLastTerm && cand.log.length >= peer.log.length);
      if (peer.currentTerm === cand.currentTerm && (peer.votedFor === null || peer.votedFor === cand.id) && logOk) {
        peer.votedFor = cand.id;
        votes += 1;
      }
    }

    if (votes > this.nodes.length / 2) {
      for (const n of this.nodes) {
        if (n.id !== cand.id && this.canCommunicate(cand.id, n.id) && n.alive) n.role = 'FOLLOWER';
      }
      cand.role = 'LEADER';
      return true;
    }
    cand.role = 'FOLLOWER';
    return false;
  }

  propose(command: string): { committed: boolean; term: number; index: number } {
    const leaders = this.nodes.filter((n) => n.alive && n.role === 'LEADER');
    const leader = leaders.sort((a, b) => b.currentTerm - a.currentTerm)[0];
    if (!leader) return { committed: false, term: 0, index: -1 };

    const entry: LogEntry = { term: leader.currentTerm, command };
    leader.log.push(entry);
    const idx = leader.log.length - 1;
    let acks = 1;

    for (const peer of this.nodes) {
      if (peer.id === leader.id || !peer.alive || !this.canCommunicate(leader.id, peer.id)) continue;
      if (peer.currentTerm > leader.currentTerm) {
        leader.role = 'FOLLOWER';
        leader.currentTerm = peer.currentTerm;
        return { committed: false, term: leader.currentTerm, index: -1 };
      }
      peer.currentTerm = leader.currentTerm;
      peer.role = 'FOLLOWER';
      peer.log = leader.log.map((e) => ({ ...e }));
      acks += 1;
    }

    if (acks > this.nodes.length / 2) {
      leader.commitIndex = idx;
      for (const peer of this.nodes) {
        if (peer.alive && this.canCommunicate(leader.id, peer.id)) peer.commitIndex = idx;
      }
      return { committed: true, term: leader.currentTerm, index: idx };
    }
    return { committed: false, term: leader.currentTerm, index: idx };
  }
}
