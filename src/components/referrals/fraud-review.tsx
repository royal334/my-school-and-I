'use client';

import { useEffect, useState } from 'react';

type Flag = {
  id: string;
  referral_id: string;
  signal_type: string;
  detail: Record<string, unknown>;
  status: string;
  created_at: string;
  reviewed_at: string | null;
  referrals?: { code_type: string; status: string; attributed_at: string } | null;
  referrer?: { full_name: string | null; email: string | null } | null;
  referee?: { full_name: string | null; email: string | null } | null;
  reward_ledger_entries?: Array<{ id: string; amount_kobo: number; status: string; source_system: string }> | null;
};

function moneyKobo(kobo: number) { return `₦${(Number(kobo || 0) / 100).toLocaleString()}`; }

export function FraudReview() {
  const [flags, setFlags] = useState<Flag[]>([]);
  const [status, setStatus] = useState('open');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [manual, setManual] = useState({ referral_id: '', reason: '' });

  async function load(s = status) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/referrals/fraud-flags?status=${encodeURIComponent(s)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setFlags(json.flags || []);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [status]);

  async function decide(id: string, decision: 'confirmed' | 'dismissed') {
    if (!confirm(`${decision === 'confirmed' ? 'Confirm fraud (void rewards, reject referral)' : 'Dismiss flag (release rewards, backfill blocked actions)'}?`)) return;
    const res = await fetch(`/api/admin/referrals/fraud-flags/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: decision }),
    });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    await load();
  }

  async function createManualFlag(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/admin/referrals/fraud-flags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(manual),
    });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    setManual({ referral_id: '', reason: '' });
    setStatus('open');
    await load('open');
  }

  return (
    <div className="space-y-4">
      <form onSubmit={createManualFlag} className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-4 text-xs">
        <label className="flex-1 min-w-48">Referral ID
          <input className="border rounded px-2 py-1.5 w-full mt-1 bg-background text-sm" placeholder="uuid" value={manual.referral_id} onChange={e => setManual({ ...manual, referral_id: e.target.value })} required />
        </label>
        <label className="flex-1 min-w-48">Reason
          <input className="border rounded px-2 py-1.5 w-full mt-1 bg-background text-sm" value={manual.reason} onChange={e => setManual({ ...manual, reason: e.target.value })} />
        </label>
        <button type="submit" className="px-3 py-1.5 rounded bg-primary text-primary-foreground text-sm">Flag & hold rewards</button>
      </form>
      <div className="flex flex-wrap items-center gap-2">
        {['open', 'confirmed', 'dismissed', 'all'].map((s) => (
          <button key={s} onClick={() => setStatus(s)} className={`px-3 py-1.5 rounded border text-sm capitalize ${status === s ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>
            {s}
          </button>
        ))}
        <button onClick={() => load()} className="px-3 py-1.5 rounded border text-sm ml-auto">Refresh</button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-2">
          {flags.length === 0 && <p className="text-sm text-muted-foreground">No flags in this view.</p>}
          {flags.map((f) => (
            <div key={f.id} className="rounded-xl border border-border bg-card p-4 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{f.signal_type} <span className="text-xs text-muted-foreground">({f.status})</span></div>
                <span className="text-xs text-muted-foreground">{new Date(f.created_at).toLocaleString()}</span>
              </div>
              <div className="text-xs text-muted-foreground">
                Referrer: {f.referrer?.full_name || '—'} ({f.referrer?.email || '—'}) ·{' '}
                Referee: {f.referee?.full_name || '—'} ({f.referee?.email || '—'}) ·{' '}
                Referral: {f.referrals?.code_type || '—'}, {f.referrals?.status || '—'}
              </div>
              {(f.reward_ledger_entries?.length ?? 0) > 0 && (
                <div className="text-xs text-muted-foreground">
                  Ledger: {f.reward_ledger_entries!.map((e) => `${moneyKobo(e.amount_kobo)} (${e.status})`).join(', ')}
                </div>
              )}
              <pre className="text-xs rounded bg-muted p-2 overflow-x-auto">{JSON.stringify(f.detail, null, 2)}</pre>
              {f.status === 'open' && (
                <div className="flex gap-2">
                  <button onClick={() => decide(f.id, 'confirmed')} className="px-3 py-1.5 rounded border border-destructive text-destructive text-sm">Confirm fraud</button>
                  <button onClick={() => decide(f.id, 'dismissed')} className="px-3 py-1.5 rounded border text-sm">Dismiss & release</button>
                </div>
              )}
              {f.reviewed_at && <div className="text-xs text-muted-foreground">Reviewed {new Date(f.reviewed_at).toLocaleString()}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
