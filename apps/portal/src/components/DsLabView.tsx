import { useState } from 'react';
import { apiFetch } from '../api/client';

const EXPERIMENTS = [
  { id: 'raft-leader-kill', title: 'Raft Consensus: Leader Kill & Re-Election', desc: 'Elect n1, commit log, kill n1, elect n3 via majority quorum, replicate new command.' },
  { id: 'quorum-read-repair', title: 'CAP Quorum KV (N=3, R=2, W=2) & Read Repair', desc: 'Write while node-0 is down, bring node-0 back, observe stale replica auto-repair.' },
  { id: 'crdt-collab-sync', title: 'Scenario 9: CRDT Collaborative Warehouse Ops', desc: 'Concurrent partitioned PN-Counter & OR-Set updates converge deterministically on merge.' },
  { id: 'multi-region-failover', title: 'Scenario 6: 3-Region Outage & Failover', desc: 'Replicate EU write, kill eu-west, measure RTT failover routing to closest healthy region.' },
];

export function DsLabView() {
  const [result, setResult] = useState<string>('Select an experiment to run live.');
  const [busy, setBusy] = useState(false);

  async function runExperiment(id: string) {
    setBusy(true);
    try {
      const res = await apiFetch(`/api/v1/lab/experiment/${id}`, { method: 'POST' });
      setResult(JSON.stringify(res, null, 2));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3">
        <h2 className="font-semibold text-white">Cluster & Replication Simulator</h2>
        {EXPERIMENTS.map((exp) => (
          <div key={exp.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-xs">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-cyan-300">{exp.title}</h3>
                <p className="mt-1 text-slate-400">{exp.desc}</p>
              </div>
              <button
                disabled={busy}
                onClick={() => runExperiment(exp.id)}
                className="shrink-0 rounded-lg bg-cyan-600 px-3 py-1.5 font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
              >
                Run
              </button>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2 font-semibold text-white">Reproducible Experiment Output</h3>
        <pre className="max-h-[420px] overflow-auto rounded bg-slate-950 p-3 font-mono text-xs text-emerald-300">
          {result}
        </pre>
      </div>
    </div>
  );
}
