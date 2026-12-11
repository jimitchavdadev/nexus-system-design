import { useEffect, useState } from 'react';
import { apiFetch, formatMoney } from '../api/client';
import type { CartItem, NotificationRecord, OrderRecord, Product } from '../types/models';

export function CustomerView({ token }: { token: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [search, setSearch] = useState('');
  const [simOutcome, setSimOutcome] = useState<'SUCCEED' | 'FAIL'>('SUCCEED');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function refresh() {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const [p, c, o, n] = await Promise.all([
      apiFetch<{ items: Product[] }>(`/api/v1/products${q}`, {}, token),
      apiFetch<{ items: CartItem[] }>('/api/v1/cart', {}, token),
      apiFetch<{ items: OrderRecord[] }>('/api/v1/orders', {}, token),
      apiFetch<{ items: NotificationRecord[] }>('/api/v1/notifications', {}, token),
    ]);
    setProducts(p.items);
    setCart(c.items);
    setOrders(o.items);
    setNotifications(n.items);
  }

  useEffect(() => {
    refresh().catch((e) => setStatusMsg((e as Error).message));
  }, [token]);

  async function addToCart(product: Product) {
    const existing = cart.find((c) => c.product_id === product.id);
    const qty = (existing?.qty ?? 0) + 1;
    await apiFetch('/api/v1/cart/items', { method: 'PUT', body: JSON.stringify({ productId: product.id, qty }) }, token);
    setStatusMsg(`Added ${product.title} to cart.`);
    await refresh();
  }

  async function checkout() {
    if (cart.length === 0) return;
    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await apiFetch<{ order: OrderRecord; payment: { status: string; tx_ref: string } }>(
        '/api/v1/orders',
        {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({
            items: cart.map((c) => ({ productId: c.product_id, qty: c.qty })),
            simulatePayment: simOutcome,
            clearCart: true,
          }),
        },
        token
      );
      setStatusMsg(`Order ${res.order.status} (Payment ${res.payment.status} · ${res.payment.tx_ref})`);
      await refresh();
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  async function cancelOrder(id: string) {
    try {
      await apiFetch(`/api/v1/orders/${id}/cancel`, { method: 'POST' }, token);
      setStatusMsg(`Cancelled order ${id.slice(0, 8)} and issued refund/stock release.`);
      await refresh();
    } catch (err) {
      setStatusMsg((err as Error).message);
    }
  }

  const cartTotal = cart.reduce((sum, i) => sum + i.price_cents * i.qty, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <div className="flex gap-2">
          <input
            className="flex-1 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-sm"
            placeholder="Search verified local inventory..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button onClick={() => refresh()} className="rounded-lg bg-slate-800 px-4 py-2 text-sm hover:bg-slate-700">
            Search
          </button>
        </div>

        {statusMsg && <div className="rounded-lg border border-cyan-800 bg-cyan-950/50 px-3 py-2 text-xs text-cyan-200">{statusMsg}</div>}

        <div className="grid gap-3 sm:grid-cols-2">
          {products.map((p) => {
            const available = p.on_hand - p.reserved;
            return (
              <div key={p.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-xs uppercase tracking-wider text-cyan-400">{p.category}</span>
                    <h3 className="font-semibold text-white">{p.title}</h3>
                  </div>
                  <span className="font-mono text-sm font-semibold text-emerald-400">{formatMoney(p.price_cents)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{p.description}</p>
                <div className="mt-3 flex items-center justify-between">
                  <span className="text-xs text-slate-300">Available: <strong>{available}</strong> (On hand: {p.on_hand})</span>
                  <button
                    disabled={available <= 0}
                    onClick={() => addToCart(p)}
                    className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 disabled:bg-slate-800 disabled:text-slate-500"
                  >
                    {available > 0 ? 'Add to Cart' : 'Out of Stock'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Order History</h3>
          <div className="space-y-2 text-xs">
            {orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950 px-3 py-2">
                <div>
                  <span className="font-mono text-slate-300">{o.id.slice(0, 8)}</span>
                  <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">{o.status}</span>
                  <span className="ml-2 text-slate-400">Pay: {o.payment_status ?? 'N/A'}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-emerald-400">{formatMoney(o.total_cents)}</span>
                  {(o.status === 'CONFIRMED' || o.status === 'PENDING_PAYMENT') && (
                    <button onClick={() => cancelOrder(o.id)} className="text-rose-400 hover:underline">
                      Cancel & Refund
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-3 font-semibold text-white">Cart & Idempotent Checkout</h3>
          {cart.length === 0 ? (
            <p className="text-xs text-slate-400">Your cart is empty.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {cart.map((c) => (
                <div key={c.id} className="flex justify-between text-slate-200">
                  <span>{c.title} × {c.qty}</span>
                  <span className="font-mono">{formatMoney(c.price_cents * c.qty)}</span>
                </div>
              ))}
              <div className="border-t border-slate-800 pt-2 flex justify-between font-semibold text-white">
                <span>Total</span>
                <span>{formatMoney(cartTotal)}</span>
              </div>
              <select
                className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs"
                value={simOutcome}
                onChange={(e) => setSimOutcome(e.target.value as 'SUCCEED' | 'FAIL')}
              >
                <option value="SUCCEED">Simulate Payment: SUCCEED</option>
                <option value="FAIL">Simulate Payment: FAIL (Decline)</option>
              </select>
              <button onClick={checkout} className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
                Place Order (Idempotent)
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
          <h3 className="mb-2 font-semibold text-white">Notifications</h3>
          <div className="space-y-2 text-xs">
            {notifications.slice(0, 6).map((n) => (
              <div key={n.id} className="rounded border border-slate-800 bg-slate-950 p-2">
                <div className="flex justify-between font-medium text-slate-200">
                  <span>{n.title}</span>
                  <span className="text-[10px] text-cyan-400">{n.status}</span>
                </div>
                <p className="mt-0.5 text-slate-400">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
