import { useState } from 'react';
import { apiFetch } from '../api/client';

export function IntelligenceView({ token }: { token: string }) {
  const [question, setQuestion] = useState(
    'Which products are likely to run out of stock this week, and which orders are experiencing unusual delivery delays?'
  );
  const [response, setResponse] = useState<{ mode: string; answer: string; evidence: unknown } | null>(null);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const res = await apiFetch<{ mode: string; answer: string; evidence: unknown }>(
      '/api/v1/intelligence/ask',
      { method: 'POST', body: JSON.stringify({ question }) },
      token
    );
    setResponse(res);
  }

  return (
    <div className="space-y-4">
      <form onSubmit={ask} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-white">Local Business Intelligence & RAG Assistant</h2>
          <span className="rounded bg-emerald-950 px-2 py-0.5 text-[11px] text-emerald-300">Offline Deterministic Fallback Active</span>
        </div>
        <textarea
          rows={2}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-white"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="rounded-lg bg-cyan-600 px-4 py-2 text-xs font-medium text-white hover:bg-cyan-500">
          Query Local Data
        </button>
      </form>

      {response && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 space-y-3 text-xs">
          <div className="text-[11px] font-mono text-cyan-400">Engine: {response.mode}</div>
          <p className="text-sm text-white">{response.answer}</p>
          <pre className="overflow-auto rounded bg-slate-950 p-3 font-mono text-[11px] text-slate-300">
            {JSON.stringify(response.evidence, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
