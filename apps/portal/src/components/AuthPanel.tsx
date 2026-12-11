import { useState } from 'react';
import { apiFetch } from '../api/client';
import type { AuthSession } from '../types/models';

interface Props {
  onLogin: (session: AuthSession) => void;
}

export function AuthPanel({ onLogin }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [tenantSlug, setTenantSlug] = useState('acme-local');
  const [email, setEmail] = useState('customer@acme.local');
  const [password, setPassword] = useState('NexusPass123!');
  const [fullName, setFullName] = useState('New Operator');
  const [role, setRole] = useState<'CUSTOMER' | 'RETAILER'>('CUSTOMER');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const path = mode === 'login' ? '/api/v1/auth/login' : '/api/v1/auth/register';
      const body = mode === 'login'
        ? { tenantSlug, email, password }
        : { tenantSlug, email, password, fullName, role };
      const session = await apiFetch<AuthSession>(path, { method: 'POST', body: JSON.stringify(body) });
      onLogin(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function quickDemo(demoEmail: string) {
    setError(null);
    setBusy(true);
    try {
      const session = await apiFetch<AuthSession>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ tenantSlug: 'acme-local', email: demoEmail, password: 'NexusPass123!' }),
      });
      onLogin(session);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto mt-12 max-w-md rounded-xl border border-slate-800 bg-slate-900/80 p-6 shadow-xl">
      <div className="mb-5 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">NEXUS Tenant Sign-In</h2>
        <button
          type="button"
          onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
          className="text-xs text-cyan-400 hover:underline"
        >
          {mode === 'login' ? 'Create account' : 'Existing account'}
        </button>
      </div>

      <form onSubmit={submit} className="space-y-3">
        <input
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          value={tenantSlug}
          onChange={(e) => setTenantSlug(e.target.value)}
          placeholder="Tenant slug (e.g. acme-local)"
        />
        <input
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
        />
        <input
          type="password"
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
        />
        {mode === 'register' && (
          <>
            <input
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Full name"
            />
            <select
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm"
              value={role}
              onChange={(e) => setRole(e.target.value as 'CUSTOMER' | 'RETAILER')}
            >
              <option value="CUSTOMER">Customer</option>
              <option value="RETAILER">Retailer</option>
            </select>
          </>
        )}
        {error && <p className="text-xs text-rose-400">{error}</p>}
        <button
          disabled={busy}
          className="w-full rounded-lg bg-cyan-600 py-2 text-sm font-medium text-white hover:bg-cyan-500 disabled:opacity-50"
        >
          {busy ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Register'}
        </button>
      </form>

      {import.meta.env.DEV && (
        <div className="mt-5 border-t border-slate-800 pt-4">
          <p className="mb-2 text-xs text-slate-400">Dev-only local tenant shortcuts (`acme-local`):</p>
          <div className="grid grid-cols-3 gap-2">
            <button type="button" onClick={() => quickDemo('customer@acme.local')} className="rounded bg-slate-800 px-2 py-1.5 text-xs hover:bg-slate-700">
              Customer
            </button>
            <button type="button" onClick={() => quickDemo('retailer@acme.local')} className="rounded bg-slate-800 px-2 py-1.5 text-xs hover:bg-slate-700">
              Retailer
            </button>
            <button type="button" onClick={() => quickDemo('admin@acme.local')} className="rounded bg-slate-800 px-2 py-1.5 text-xs hover:bg-slate-700">
              Admin
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
