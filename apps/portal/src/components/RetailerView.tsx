import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../api/client';
import type { OrderRecord, Product } from '../types/models';

export function RetailerView({ token }: { token: string }) {
  const [stores, setStores] = useState<Array<{ id: string; name: string }>>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Electronics');
  const [priceCents, setPriceCents] = useState(4900);
  const [skuCode, setSkuCode] = useState('');
  const [initialStock, setInitialStock] = useState(10);
  const [msg, setMsg] = useState<string | null>(null);

  async function refresh() {
    const [s, p, o] = await Promise.all([
      apiFetch<{ items: Array<{ id: string; name: string }> }>('/api/v1/stores', {}, token),
      apiFetch<{ items: Product[] }>('/api/v1/products', {}, token),
      apiFetch<{ items: OrderRecord[] }>('/api/v1/orders', {}, token),
    ]);
    setStores(s.items);
    setProducts(p.items);
    setOrders(o.items);
  }

  useEffect(() => {
    refresh().catch((e) => setMsg((e as Error).message));
  }, [token]);

  async function createProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!stores[0]) return;
    try {
      await apiFetch('/api/v1/products', {
        method: 'POST',
        body: JSON.stringify({
          storeId: stores[0].id,
          title,
          category,
          priceCents: Number(priceCents),
          skuCode,
          initialStock: Number(initialStock),
        }),
      }, token);
      setTitle('');
      setSkuCode('');
      setMsg('Product & SKU inventory created.');
      await refresh();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function adjustStock(productId: string, delta: number) {
    try {
      await apiFetch(`/api/v1/inventory/${productId}/adjust`, {
        method: 'POST',
        body: JSON.stringify({ delta }),
      }, token);
      await refresh();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  async function fulfill(orderId: string) {
    try {
      await apiFetch(`/api/v1/orders/${orderId}/fulfill`, { method: 'POST' }, token);
      setMsg(`Order ${orderId.slice(0, 8)} marked FULFILLED.`);
      await refresh();
    } catch (err) {
      setMsg((err as Error).message);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Create Product & Initial Inventory</h3>
          <form onSubmit={createProduct} className="grid gap-2 sm:grid-cols-2">
            <input className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
            <input className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="SKU Code" value={skuCode} onChange={(e) => setSkuCode(e.target.value)} required />
            <input className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Category" value={category} onChange={(e) => setCategory(e.target.value)} required />
            <input type="number" className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Price cents" value={priceCents} onChange={(e) => setPriceCents(Number(e.target.value))} required />
            <input type="number" className="rounded border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs" placeholder="Initial stock" value={initialStock} onChange={(e) => setInitialStock(Number(e.target.value))} required />
            <button className="rounded bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500">Add Product</button>
          </form>
          {msg && <p className="mt-2 text-xs text-cyan-300">{msg}</p>}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Inventory Control</h3>
          <div className="space-y-2 text-xs">
            {products.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
                <div>
                  <span className="font-medium text-white">{p.title}</span>
                  <span className="ml-2 text-slate-400">{formatMoney(p.price_cents)} · OnHand {p.on_hand} / Res {p.reserved}</span>
                </div>
                <div className="flex gap-1.5">
                  <button onClick={() => adjustStock(p.id, 5)} className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">+5</button>
                  <button onClick={() => adjustStock(p.id, -1)} className="rounded bg-slate-800 px-2 py-1 hover:bg-slate-700">-1</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-3 font-semibold text-white">Tenant Order Fulfilment Queue</h3>
        <div className="space-y-2 text-xs">
          {orders.map((o) => (
            <div key={o.id} className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
              <div>
                <span className="font-mono text-slate-300">{o.id.slice(0, 8)}</span>
                <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5">{o.status}</span>
                <span className="ml-2 text-emerald-400">{formatMoney(o.total_cents)}</span>
              </div>
              {o.status === 'CONFIRMED' && (
                <button onClick={() => fulfill(o.id)} className="rounded bg-emerald-600 px-2.5 py-1 text-white hover:bg-emerald-500">
                  Fulfill
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
