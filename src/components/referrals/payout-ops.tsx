'use client';

import { useEffect, useState } from 'react';

type Entry = {
  id: string;
  user_id: string;
  source_system: string;
  amount_kobo: number;
  action_type: string | null;
  created_at: string;
  status: string;
  payment_reference: string | null;
  notes: string | null;
  profile?: { full_name: string | null; email: string | null; phone_number: string | null } | null;
};

function moneyKobo(kobo: number) { return `₦${(Number(kobo || 0) / 100).toLocaleString()}`; }

export function PayoutOps() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [source, setSource] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refs, setRefs] = useState<Record<string, string>>({});

  async function load(s = source) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/referrals/payouts${s ? `?source_system=${encodeURIComponent(s)}` : ''}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setEntries(json.entries || []);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  useEffect(() => { load(); }, [source]);

  async function markPaid(id: string) {
    const paymentReference = (refs[id] || '').trim();
    if (!paymentReference) return alert('Enter a transfer/payment reference first.');
    const res = await fetch(`/api/admin/referrals/payouts/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment_reference: paymentReference }),
    });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    await load();
  }

  const totalKobo = entries.reduce((sum, e) => sum + Number(e.amount_kobo || 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {['', 'ambassador', 'loop_prize'].map((s) => (
          <button key={s || 'all'} onClick={() => setSource(s)} className={`px-3 py-1.5 rounded border text-sm ${source === s ? 'bg-primary text-primary-foreground' : 'bg-card'}`}>
            {s || 'All sources'}
          </button>
        ))}
        <a href="/api/admin/referrals/payouts?format=csv" className="px-3 py-1.5 rounded border text-sm ml-auto">Export CSV</a>
      </div>
      <p className="text-sm text-muted-foreground">
        {entries.length} payable entries · Total <strong>{moneyKobo(totalKobo)}</strong>. Held/fraud-review entries are structurally excluded.
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {loading ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-2">
          {entries.length === 0 && <p className="text-sm text-muted-foreground">No payable entries.</p>}
          {entries.map((e) => (
            <div key={e.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="space-y-1">
                <div className="font-medium">{moneyKobo(e.amount_kobo)} <span className="text-xs text-muted-foreground">· {e.source_system}{e.action_type ? ` · ${e.action_type}` : ''}</span></div>
                <div className="text-xs text-muted-foreground">
                  {e.profile?.full_name || '—'} ({e.profile?.email || '—'}) · {new Date(e.created_at).toLocaleDateString()}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="border rounded px-2 py-1.5 bg-background text-sm w-48"
                  placeholder="Transfer reference"
                  value={refs[e.id] ?? ''}
                  onChange={(ev) => setRefs({ ...refs, [e.id]: ev.target.value })}
                />
                <button onClick={() => markPaid(e.id)} className="px-3 py-1.5 rounded bg-primary text-primary-foreground text-sm">Record paid</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
