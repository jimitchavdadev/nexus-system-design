import type { FastifyInstance } from 'fastify';
import { RaftCluster } from '@nexus/labs/raft';
import { ORSet, PNCounter } from '@nexus/labs/crdt';
import { QuorumKvCluster } from '@nexus/labs/quorum';
import { ThreeRegionSimulator } from '@nexus/sims/multi-region';

export function registerLabRoutes(app: FastifyInstance): void {
  app.post('/api/v1/lab/experiment/:name', async (req) => {
    const { name } = req.params as { name: string };

    if (name === 'raft-leader-kill') {
      const raft = new RaftCluster(['n1', 'n2', 'n3', 'n4', 'n5']);
      raft.electLeader('n1');
      const c1 = raft.propose('SET sku-1=50');
      raft.killNode('n1');
      const elected = raft.electLeader('n3');
      const c2 = raft.propose('SET sku-1=49');
      return { experiment: name, c1, leaderKilled: 'n1', newLeader: 'n3', elected, c2, nodes: raft.nodes };
    }

    if (name === 'quorum-read-repair') {
      const kv = new QuorumKvCluster(3, 2, 2);
      const putRes = kv.put('stock:sku-1', '12');
      kv.setAlive(0, false);
      const put2 = kv.put('stock:sku-1', '11');
      kv.setAlive(0, true);
      const readRes = kv.get('stock:sku-1');
      return { experiment: name, putRes, put2, readRes };
    }

    if (name === 'crdt-collab-sync') {
      const mgrA = new PNCounter();
      const mgrB = new PNCounter();
      mgrA.increment('mgr-a', 10);
      mgrB.decrement('mgr-b', 3);
      mgrA.merge(mgrB);
      mgrB.merge(mgrA);

      const notesA = new ORSet<string>();
      const notesB = new ORSet<string>();
      notesA.add('priority-pick', 't1');
      notesB.add('fragile-pack', 't2');
      notesA.merge(notesB);
      return { experiment: name, convergedStock: mgrA.value(), symmetric: mgrA.value() === mgrB.value(), notes: notesA.values() };
    }

    if (name === 'multi-region-failover') {
      const sim = new ThreeRegionSimulator();
      sim.write('eu-west', 'order:101', 'CONFIRMED', 100);
      sim.replicateAll();
      sim.setRegionHealth('eu-west', false);
      const route = sim.routeClient('eu-west');
      return { experiment: name, failedRegion: 'eu-west', failoverRoute: route, replicatedValue: sim.read(route.targetRegion, 'order:101') };
    }

    return { error: 'Unknown experiment' };
  });
}
