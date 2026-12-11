import { useEffect, useState } from 'react';
import { apiFetch } from '../api/client';
import type { Product } from '../types/models';

interface Warehouse { id: string; name: string; region: string; }
interface Batch { id: string; warehouse_name: string; product_title: string; batch_code: string; bin_code: string; qty: number; }

export function WarehouseView({ token }: { token: string }) {
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [whName, setWhName] = useState('');
  const [region, setRegion] = useState('local-east');
  const [selectedWh, setSelectedWh] = useState('');
  const [selectedProd, setSelectedProd] = useState('');
  const [batchCode, setBatchCode] = useState('');
  const [qty, setQty] = useState(20);
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const [w, b, p] = await Promise.all([
      apiFetch<{ items: Warehouse[] }>('/api/v1/warehouses', {}, token),
      apiFetch<{ items: Batch[] }>('/api/v1/warehouses/batches', {}, token),
      apiFetch<{ items: Product[] }>('/api/v1/products', {}, token),
    ]);
    setWarehouses(w.items);
    setBatches(b.items);
    setProducts(p.items);
    if (!selectedWh && w.items[0]) setSelectedWh(w.items[0].id);
    if (!selectedProd && p.items[0]) setSelectedProd(p.items[0].id);
  }

  useEffect(() => {
    refresh().catch((e) => setMsg((e as Error).message));
  }, [token]);

  async function createWh(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/v1/warehouses', { method: 'POST', body: JSON.stringify({ name: whName, region }) }, token);
    setWhName('');
    setMsg('Warehouse registered.');
    await refresh();
  }

  async function addBatch(e: React.FormEvent) {
    e.preventDefault();
    await apiFetch('/api/v1/warehouses/batches', {
      method: 'POST',
      body: JSON.stringify({ warehouseId: selectedWh, productId: selectedProd, batchCode, qty: Number(qty) }),
    }, token);
    setBatchCode('');
    setMsg('Warehouse batch received.');
    await refresh();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Register Warehouse</h3>
          <form onSubmit={createWh} className="flex gap-2">
            <input className="flex-1 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Warehouse Name" value={whName} onChange={(e) => setWhName(e.target.value)} required />
            <input className="w-32 rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" value={region} onChange={(e) => setRegion(e.target.value)} />
            <button className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white">Add</button>
          </form>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Receive Batch Stock</h3>
          <form onSubmit={addBatch} className="grid gap-2 sm:grid-cols-2">
            <select className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs" value={selectedWh} onChange={(e) => setSelectedWh(e.target.value)}>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.region})</option>)}
            </select>
            <select className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs" value={selectedProd} onChange={(e) => setSelectedProd(e.target.value)}>
              {products.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
            <input className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Batch Code" value={batchCode} onChange={(e) => setBatchCode(e.target.value)} required />
            <input type="number" className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" value={qty} onChange={(e) => setQty(Number(e.target.value))} required />
            <button className="sm:col-span-2 rounded bg-emerald-600 py-1.5 text-xs font-medium text-white">Receive Lot</button>
          </form>
          {msg && <p className="mt-2 text-xs text-cyan-300">{msg}</p>}
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-3 font-semibold text-white">Active Warehouse Batches</h3>
        <div className="space-y-2 text-xs">
          {batches.map((b) => (
            <div key={b.id} className="flex justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
              <span><strong>{b.warehouse_name}</strong> · {b.product_title} ({b.batch_code})</span>
              <span className="font-mono text-emerald-400">Qty: {b.qty} · Bin {b.bin_code}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
