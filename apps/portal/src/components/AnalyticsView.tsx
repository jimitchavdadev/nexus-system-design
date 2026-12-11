import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../api/client';

interface Summary {
  kpis: { totalOrders: number; confirmedGmvCents: number; failedOrders: number };
  lowStockRisks: Array<{ id: string; title: string; sku_code: string; available: number }>;
  deliveryDelays: Array<{ order_id: string; status: string; eta_minutes: number; courier_name?: string }>;
}

export function AnalyticsView({ token }: { token: string }) {
  const [data, setData] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<Summary>('/api/v1/analytics/summary', {}, token)
      .then(setData)
      .catch((e) => setErr((e as Error).message));
  }, [token]);

  if (err) return <p className="text-xs text-rose-400">{err}</p>;
  if (!data) return <p className="text-xs text-slate-400">Computing live analytics...</p>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Confirmed GMV</p>
          <p className="mt-1 text-xl font-semibold text-emerald-400">{formatMoney(data.kpis.confirmedGmvCents)}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Total Tenant Orders</p>
          <p className="mt-1 text-xl font-semibold text-white">{data.kpis.totalOrders}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-xs text-slate-400">Failed / Compensated</p>
          <p className="mt-1 text-xl font-semibold text-amber-400">{data.kpis.failedOrders}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2 text-xs">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Predicted Stockout Risks (Available ≤ 5)</h3>
          <div className="space-y-1.5">
            {data.lowStockRisks.map((r) => (
              <div key={r.id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
                <span>{r.title} ({r.sku_code})</span>
                <span className="font-mono text-rose-400">{r.available} left</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Delivery Delay & Anomaly Monitor</h3>
          <div className="space-y-1.5">
            {data.deliveryDelays.length === 0 ? (
              <p className="text-slate-400">All active deliveries within SLA.</p>
            ) : (
              data.deliveryDelays.map((d) => (
                <div key={d.order_id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
                  <span className="font-mono">{d.order_id.slice(0, 8)} · {d.status}</span>
                  <span className="text-amber-300">ETA {d.eta_minutes}m</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
