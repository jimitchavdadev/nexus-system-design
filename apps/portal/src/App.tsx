import { useState } from 'react';
import { AdminView } from './components/AdminView';
import { AnalyticsView } from './components/AnalyticsView';
import { ArchitectureExplorerView } from './components/ArchitectureExplorerView';
import { AuthPanel } from './components/AuthPanel';
import { CustomerView } from './components/CustomerView';
import { DeliveryView } from './components/DeliveryView';
import { DsLabView } from './components/DsLabView';
import { FaultConsoleView } from './components/FaultConsoleView';
import { InfraView } from './components/InfraView';
import { IntelligenceView } from './components/IntelligenceView';
import { ObservabilityView } from './components/ObservabilityView';
import { RetailerView } from './components/RetailerView';
import { WarehouseView } from './components/WarehouseView';
import type { AuthSession } from './types/models';

type Tab = 'customer' | 'retailer' | 'warehouse' | 'delivery' | 'analytics' | 'ai' | 'admin' | 'obs' | 'chaos' | 'arch' | 'infra' | 'dslab';

export function App() {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [tab, setTab] = useState<Tab>('customer');

  function handleLogin(next: AuthSession) {
    setSession(next);
    if (next.user.role === 'ADMIN') setTab('admin');
    else if (next.user.role === 'RETAILER') setTab('retailer');
    else setTab('customer');
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="rounded bg-cyan-600 px-2 py-0.5 text-xs font-bold tracking-wider">NEXUS</span>
            <span className="text-sm font-medium text-slate-300">Local Commerce & Logistics Network</span>
          </div>
          {session && (
            <div className="flex items-center gap-3 text-xs">
              <div className="flex rounded-lg border border-slate-800 bg-slate-950 p-0.5">
                <button onClick={() => setTab('customer')} className={`rounded px-2.5 py-1 ${tab === 'customer' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Storefront</button>
                {(session.user.role === 'RETAILER' || session.user.role === 'ADMIN') && (
                  <>
                    <button onClick={() => setTab('retailer')} className={`rounded px-2.5 py-1 ${tab === 'retailer' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Retailer</button>
                    <button onClick={() => setTab('warehouse')} className={`rounded px-2.5 py-1 ${tab === 'warehouse' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Warehouse</button>
                    <button onClick={() => setTab('delivery')} className={`rounded px-2.5 py-1 ${tab === 'delivery' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Delivery</button>
                    <button onClick={() => setTab('analytics')} className={`rounded px-2.5 py-1 ${tab === 'analytics' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Analytics</button>
                    <button onClick={() => setTab('ai')} className={`rounded px-2.5 py-1 ${tab === 'ai' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>AI Intel</button>
                  </>
                )}
                {session.user.role === 'ADMIN' && (
                  <>
                    <button onClick={() => setTab('admin')} className={`rounded px-2.5 py-1 ${tab === 'admin' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Admin</button>
                    <button onClick={() => setTab('obs')} className={`rounded px-2.5 py-1 ${tab === 'obs' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Observability</button>
                    <button onClick={() => setTab('chaos')} className={`rounded px-2.5 py-1 ${tab === 'chaos' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Chaos</button>
                    <button onClick={() => setTab('arch')} className={`rounded px-2.5 py-1 ${tab === 'arch' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Architecture</button>
                    <button onClick={() => setTab('infra')} className={`rounded px-2.5 py-1 ${tab === 'infra' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Infra</button>
                    <button onClick={() => setTab('dslab')} className={`rounded px-2.5 py-1 ${tab === 'dslab' ? 'bg-cyan-600 text-white' : 'text-slate-400'}`}>Cluster</button>
                  </>
                )}
              </div>
              <span className="text-slate-400">{session.user.email} ({session.user.role})</span>
              <button onClick={() => setSession(null)} className="rounded bg-slate-800 px-2.5 py-1 hover:bg-slate-700">Sign Out</button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-6">
        {!session ? (
          <AuthPanel onLogin={handleLogin} />
        ) : tab === 'customer' ? (
          <CustomerView token={session.accessToken} />
        ) : tab === 'retailer' ? (
          <RetailerView token={session.accessToken} />
        ) : tab === 'warehouse' ? (
          <WarehouseView token={session.accessToken} />
        ) : tab === 'delivery' ? (
          <DeliveryView token={session.accessToken} />
        ) : tab === 'analytics' ? (
          <AnalyticsView token={session.accessToken} />
        ) : tab === 'ai' ? (
          <IntelligenceView token={session.accessToken} />
        ) : tab === 'obs' ? (
          <ObservabilityView />
        ) : tab === 'chaos' ? (
          <FaultConsoleView />
        ) : tab === 'arch' ? (
          <ArchitectureExplorerView />
        ) : tab === 'infra' ? (
          <InfraView />
        ) : tab === 'dslab' ? (
          <DsLabView />
        ) : (
          <AdminView token={session.accessToken} />
        )}
      </main>
    </div>
  );
}
