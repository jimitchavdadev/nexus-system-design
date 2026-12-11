export function InfraView() {
  const profiles = [
    { name: 'Profile A — Lightweight Native', cmd: 'make dev-lite', ram: '~540 MB', stack: 'Vite + core-commerce + host PG18' },
    { name: 'Profile B — Full Docker Compose', cmd: 'docker compose up -d', ram: '≤ 4.0 GB cap', stack: 'NGINX + PG + Redis + Redpanda + Toxiproxy + Prometheus' },
    { name: 'Profile C — Local k3d (Optional)', cmd: 'kubectl apply -f infrastructure/local-kubernetes/', ram: '~1.6 GB', stack: 'Single-node K8s + HPA + NetworkPolicy' },
  ];

  const budget = [
    { item: 'Source, Docs & TLA+ Tools', cap: '500 MB' },
    { item: 'Databases & Indexes', cap: '1,500 MB' },
    { item: 'Logs & Observability', cap: '1,000 MB' },
    { item: 'Test & Simulation Datasets', cap: '1,000 MB' },
    { item: 'Build Artifacts & Docker', cap: '2,000 MB' },
    { item: 'Optional Local AI Model (0 MB default)', cap: '3,000 MB' },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2 text-xs">
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Local Execution Profiles</h3>
        {profiles.map((p) => (
          <div key={p.name} className="rounded-lg border border-slate-800 bg-slate-950 p-3">
            <div className="flex justify-between font-semibold text-cyan-300">
              <span>{p.name}</span>
              <span>{p.ram}</span>
            </div>
            <p className="mt-1 text-slate-400">{p.stack}</p>
            <code className="mt-1 block text-[11px] text-emerald-400">{p.cmd}</code>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <h3 className="text-sm font-semibold text-white">Strict 10 GB Attributable Storage Budget</h3>
        {budget.map((b) => (
          <div key={b.item} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
            <span className="text-slate-200">{b.item}</span>
            <span className="font-mono text-amber-300">{b.cap}</span>
          </div>
        ))}
        <p className="text-slate-400">Enforced by <code>scripts/storage-audit.sh</code> (Warn 7 GB · Block 8 GB · Hard Fail 10 GB).</p>
      </div>
    </div>
  );
}
