import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../api/client';

interface HealthRes {
  status: string;
  metrics: { requestsTotal: number; errorsTotal: number; avgLatencyMs: number; p95LatencyMs: number };
}

interface AuditItem {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string;
  correlation_id: string;
  created_at: string;
}

interface LedgerItem {
  id: string;
  account_code: string;
  amount_signed: number;
  entry_type: string;
  created_at: string;
}

export function AdminView({ token }: { token: string }) {
  const [health, setHealth] = useState<HealthRes | null>(null);
  const [audits, setAudits] = useState<AuditItem[]>([]);
  const [ledger, setLedger] = useState<{ entries: LedgerItem[]; netSum: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<HealthRes>('/health'),
      apiFetch<{ items: AuditItem[] }>('/api/v1/admin/audit-logs', {}, token),
      apiFetch<{ entries: LedgerItem[]; netSum: number }>('/api/v1/admin/ledger', {}, token),
    ])
      .then(([h, a, l]) => {
        setHealth(h);
        setAudits(a.items);
        setLedger(l);
      })
      .catch((e) => setError((e as Error).message));
  }, [token]);

  if (error) return <div className="rounded-lg border border-rose-800 bg-rose-950/50 p-4 text-xs text-rose-300">{error}</div>;

  return (
    <div className="space-y-6">
      {health && (
        <div className="grid gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Service Health</p>
            <p className="mt-1 text-lg font-semibold text-emerald-400">{health.status.toUpperCase()}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Total Requests</p>
            <p className="mt-1 text-lg font-semibold text-white">{health.metrics.requestsTotal}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">P95 Latency</p>
            <p className="mt-1 text-lg font-semibold text-cyan-400">{health.metrics.p95LatencyMs} ms</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-xs text-slate-400">Double-Entry Net Sum</p>
            <p className="mt-1 text-lg font-semibold text-emerald-400">{formatMoney(ledger?.netSum ?? 0)}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Immutable Audit Log</h3>
          <div className="max-h-80 space-y-1.5 overflow-auto text-xs">
            {audits.map((a) => (
              <div key={a.id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-1.5">
                <span className="font-medium text-cyan-300">{a.action}</span>
                <span className="font-mono text-slate-400">{a.resource_type}:{a.resource_id.slice(0, 8)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Double-Entry Payment Ledger</h3>
          <div className="max-h-80 space-y-1.5 overflow-auto text-xs">
            {ledger?.entries.map((e) => (
              <div key={e.id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-1.5">
                <span className="text-slate-300">{e.entry_type} · {e.account_code}</span>
                <span className={`font-mono ${e.amount_signed >= 0 ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {formatMoney(e.amount_signed)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
