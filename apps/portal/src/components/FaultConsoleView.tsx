import { useState } from 'react';
import { apiFetch } from '../api/client';

export function FaultConsoleView() {
  const [target, setTarget] = useState('payment');
  const [delayMs, setDelayMs] = useState(50);
  const [errorRate, setErrorRate] = useState(1.0);
  const [killed, setKilled] = useState(false);
  const [output, setOutput] = useState<string>('Ready to inject faults.');

  async function applyFault() {
    const res = await apiFetch('/api/v1/chaos/faults', {
      method: 'POST',
      body: JSON.stringify({ target, delayMs: Number(delayMs), errorRate: Number(errorRate), killed }),
    });
    setOutput(JSON.stringify(res, null, 2));
  }

  async function clearFault() {
    const res = await apiFetch(`/api/v1/chaos/faults/${target}`, { method: 'DELETE' });
    setOutput(JSON.stringify(res, null, 2));
  }

  async function probe() {
    const res = await fetch(`/api/v1/chaos/probe/${target}`, { method: 'POST' });
    setOutput(`HTTP ${res.status}\n` + JSON.stringify(await res.json(), null, 2));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="font-semibold text-white">Fault Injection & Circuit Breaker Console</h3>
        <div className="grid gap-2 text-xs sm:grid-cols-2">
          <select className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="payment">payment-service</option>
            <option value="inventory">inventory-service</option>
            <option value="search">search-service</option>
          </select>
          <input type="number" className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5" value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value))} placeholder="Delay ms" />
          <input type="number" step="0.1" min="0" max="1" className="rounded border border-slate-700 bg-slate-950 px-2 py-1.5" value={errorRate} onChange={(e) => setErrorRate(Number(e.target.value))} placeholder="Error rate 0..1" />
          <label className="flex items-center gap-2 text-slate-300">
            <input type="checkbox" checked={killed} onChange={(e) => setKilled(e.target.checked)} />
            Simulate Process Killed
          </label>
        </div>
        <div className="flex gap-2 text-xs">
          <button onClick={applyFault} className="rounded bg-rose-600 px-3 py-1.5 font-medium text-white">Inject Fault</button>
          <button onClick={probe} className="rounded bg-amber-600 px-3 py-1.5 font-medium text-white">Probe Dependency</button>
          <button onClick={clearFault} className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white">Heal / Clear</button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <h3 className="mb-2 font-semibold text-white">Experiment Result</h3>
        <pre className="max-h-72 overflow-auto rounded bg-slate-950 p-3 font-mono text-xs text-cyan-300">{output}</pre>
      </div>
    </div>
  );
}
