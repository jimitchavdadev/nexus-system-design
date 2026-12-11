import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import type { OrderRecord } from '../types/models';

interface Courier { id: string; name: string; lat: number; lng: number; available: boolean; active_load: number; }
interface Delivery { id: string; order_id: string; courier_name?: string; status: string; eta_minutes: number; }

export function DeliveryView({ token }: { token: string }) {
  const [couriers, setCouriers] = useState<Courier[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const [c, d, o] = await Promise.all([
      apiFetch<{ items: Courier[] }>('/api/v1/couriers', {}, token),
      apiFetch<{ items: Delivery[] }>('/api/v1/deliveries', {}, token),
      apiFetch<{ items: OrderRecord[] }>('/api/v1/orders', {}, token),
    ]);
    setCouriers(c.items);
    setDeliveries(d.items);
    setOrders(o.items.filter((x) => x.status === 'CONFIRMED' || x.status === 'FULFILLED'));
  }

  useEffect(() => {
    refresh().catch((e) => setMsg((e as Error).message));
  }, [token]);

  async function addCourier(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/v1/couriers', { method: 'POST', body: JSON.stringify({ name }) }, token);
    setName('');
    setMsg('Courier registered.');
    await refresh();
  }

  async function assignBest(orderId: string) {
    try {
      const res = await apiFetch<{ match: { courier: { name: string }; etaMinutes: number } }>('/api/v1/deliveries/assign', {
        method: 'POST',
        body: JSON.stringify({ orderId }),
      }, token);
      setMsg(`Assigned ${res.match.courier.name} (ETA ${res.match.etaMinutes} min).`);
      await refresh();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function updateStatus(id: string, status: 'IN_TRANSIT' | 'DELIVERED' | 'FAILED') {
    await apiFetch(`/api/v1/deliveries/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status, podHash: status === 'DELIVERED' ? `pod_${id.slice(0, 8)}` : undefined }),
    }, token);
    await refresh();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Delivery Fleet</h3>
          <form onSubmit={addCourier} className="mb-3 flex gap-2">
            <input className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Courier Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <button className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white">Register</button>
          </form>
          {msg && <p className="mb-2 text-xs text-cyan-300">{msg}</p>}
          <div className="space-y-1.5 text-xs">
            {couriers.map((c) => (
              <div key={c.id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-1.5">
                <span>{c.name}</span>
                <span className="text-slate-400">Load: {c.active_load} · {c.available ? 'ONLINE' : 'OFFLINE'}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Dispatch Confirmed Orders</h3>
          <div className="space-y-1.5 text-xs">
            {orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-1.5">
                <span className="font-mono">{o.id.slice(0, 8)} ({o.status})</span>
                <button onClick={() => assignBest(o.id)} className="rounded bg-emerald-600 px-2.5 py-1 text-white">Auto-Match Courier</button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-3 font-semibold text-white">Active Deliveries</h3>
        <div className="space-y-2 text-xs">
          {deliveries.map((d) => (
            <div key={d.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
              <div>
                <span className="font-medium text-white">{d.courier_name ?? 'Unassigned'}</span>
                <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5">{d.status}</span>
                <span className="ml-2 text-slate-400">ETA {d.eta_minutes}m</span>
              </div>
              <div className="flex gap-1">
                <button onClick={() => updateStatus(d.id, 'IN_TRANSIT')} className="rounded bg-slate-800 px-2 py-1">Transit</button>
                <button onClick={() => updateStatus(d.id, 'DELIVERED')} className="rounded bg-emerald-700 px-2 py-1 text-white">PoD</button>
                <button onClick={() => updateStatus(d.id, 'FAILED')} className="rounded bg-rose-800 px-2 py-1 text-white">Fail</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
