import { useState } from 'react';

interface ArchNode {
  id: string;
  label: string;
  kind: 'EDGE' | 'SERVICE' | 'DATA' | 'BROKER';
  port: string;
  capabilities: string;
  dependsOn: string[];
  failureImpact: string;
}

const NODES: ArchNode[] = [
  { id: 'nginx', label: 'NGINX L7 LB', kind: 'EDGE', port: ':8088', capabilities: 'L7 routing, TLS termination, geo-edge simulation', dependsOn: ['gateway'], failureImpact: 'Edge ingress down; direct localhost ports still reachable in Profile A.' },
  { id: 'gateway', label: 'API Gateway / BFF', kind: 'EDGE', port: ':8100', capabilities: 'REST v1/v2, GraphQL BFF, token-bucket limiter, read cache', dependsOn: ['core', 'search', 'storage'], failureImpact: 'Rate-limiting, GraphQL BFF, and v2 response cache unavailable.' },
  { id: 'core', label: 'Core Commerce', kind: 'SERVICE', port: ':8101', capabilities: 'Auth, multi-tenancy, inventory locks, orders, saga & outbox', dependsOn: ['postgres', 'redpanda'], failureImpact: 'Checkout, auth, and order sagas halted; outbox preserves queued events.' },
  { id: 'delivery', label: 'Delivery Matcher (Go)', kind: 'SERVICE', port: ':8104', capabilities: 'Geospatial Haversine courier matching & dispatch scoring', dependsOn: ['postgres'], failureImpact: 'Auto-matching degrades to deterministic local fallback scorer.' },
  { id: 'search', label: 'BM25 + Vector Search', kind: 'SERVICE', port: ':8105', capabilities: 'Inverted index BM25, Trie autocomplete, fuzzy & vector match', dependsOn: ['postgres'], failureImpact: 'Catalog browsing falls back to PostgreSQL ILIKE query.' },
  { id: 'ws', label: 'Realtime WS/SSE', kind: 'SERVICE', port: ':8106', capabilities: 'Room presence, WebSocket fan-out, Server-Sent Events', dependsOn: ['redpanda'], failureImpact: 'Live push paused; clients poll /api/v1/notifications.' },
  { id: 'storage', label: 'CAS Object Store', kind: 'SERVICE', port: ':8109', capabilities: 'SHA-256 content-addressable store & multipart uploads', dependsOn: [], failureImpact: 'Multipart/PoD media uploads deferred.' },
  { id: 'postgres', label: 'PostgreSQL 18 (RLS)', kind: 'DATA', port: ':5432/:55432', capabilities: 'ACID OLTP, NOBYPASSRLS isolation, double-entry ledger', dependsOn: [], failureImpact: 'Critical OLTP writes halt (RPO=0 via WAL; replica failover available).' },
  { id: 'redpanda', label: 'Redpanda Event Log', kind: 'BROKER', port: ':19092', capabilities: 'Partitioned durable event streaming & replay backbone', dependsOn: [], failureImpact: 'Outbox table buffers events safely in Postgres until broker recovers.' },
];

export function ArchitectureExplorerView() {
  const [selectedId, setSelectedId] = useState('core');
  const [downIds, setDownIds] = useState<string[]>([]);

  const selected = NODES.find((n) => n.id === selectedId) ?? NODES[0]!;
  const isImpacted = (n: ArchNode) => n.dependsOn.some((d) => downIds.includes(d));

  function toggleDown(id: string) {
    setDownIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-white">Interactive Architecture Explorer</h2>
          <button onClick={() => setDownIds([])} className="rounded bg-slate-800 px-3 py-1 text-xs hover:bg-slate-700">
            Reset Nodes
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {NODES.map((n) => {
            const down = downIds.includes(n.id);
            const degraded = !down && isImpacted(n);
            return (
              <button
                key={n.id}
                onClick={() => setSelectedId(n.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  selectedId === n.id ? 'border-cyan-400 bg-slate-800' : 'border-slate-800 bg-slate-900/70'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-mono text-cyan-400">{n.kind}</span>
                  <span className={`rounded px-1.5 py-0.5 ${down ? 'bg-rose-900 text-rose-200' : degraded ? 'bg-amber-900 text-amber-200' : 'bg-emerald-900 text-emerald-200'}`}>
                    {down ? 'DOWN' : degraded ? 'DEGRADED' : 'HEALTHY'}
                  </span>
                </div>
                <p className="mt-1 text-sm font-semibold text-white">{n.label}</p>
                <p className="font-mono text-[11px] text-slate-400">{n.port}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-white">{selected.label}</h3>
        <p className="text-slate-300"><strong>Ports:</strong> {selected.port}</p>
        <p className="text-slate-300"><strong>Capabilities:</strong> {selected.capabilities}</p>
        <p className="text-slate-300"><strong>Dependencies:</strong> {selected.dependsOn.join(', ') || 'None (Leaf datastore)'}</p>
        <p className="rounded border border-slate-800 bg-slate-950 p-2.5 text-amber-200">
          <strong>Failure Blast Radius:</strong> {selected.failureImpact}
        </p>
        <button
          onClick={() => toggleDown(selected.id)}
          className={`w-full rounded-lg py-2 font-medium text-white ${downIds.includes(selected.id) ? 'bg-emerald-700' : 'bg-rose-700'}`}
        >
          {downIds.includes(selected.id) ? 'Restore Node' : 'Simulate Node Failure'}
        </button>
      </div>
    </div>
  );
}
