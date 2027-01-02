'use client';

import { useEffect, useState } from 'react';

type Campaign = any;
type Ambassador = any;

function moneyKobo(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString()}`;
}

export function AmbassadorsAdmin({ initialCampaigns, initialAmbassadors }: { initialCampaigns: Campaign[]; initialAmbassadors: Ambassador[] }) {
  const [campaigns, setCampaigns] = useState<Campaign[]>(initialCampaigns);
  const [ambassadors, setAmbassadors] = useState<Ambassador[]>(initialAmbassadors);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '', starts_at: '', ends_at: '', status: 'draft',
    tier1_max_referrals: 50, tier1_reward_kobo: 5000, tier2_max_referrals: 100, tier2_reward_kobo: 3000, tier3_reward_kobo: 1000,
    vendor_reward_kobo: 10000, listing_reward_kobo: 10000, accommodation_reward_kobo: 20000, transaction_reward_kobo: 200000,
  });

  async function createCampaign(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/admin/ambassadors/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setCampaigns((c) => [json.campaign, ...c]);
      setForm((f) => ({ ...f, name: '' }));
    } catch (err: any) { alert(err.message); } finally { setSaving(false); }
  }

  async function setStatus(id: string, status: string) {
    const res = await fetch(`/api/admin/ambassadors/campaigns/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    setCampaigns((cs) => cs.map((c) => c.id === id ? json.campaign : c));
  }

  return (
    <div className="min-h-screen bg-[#F0F5F3] pb-20 dark:bg-background">
      <div className="px-4 py-5 border-b border-border bg-background/80 backdrop-blur">
        <p className="text-xs font-semibold tracking-[0.16em] uppercase text-muted-foreground">Admin · Dormant</p>
        <h1 className="text-2xl font-semibold text-foreground">Ambassador program (dormant)</h1>
        <p className="text-sm text-muted-foreground mt-1">Super-admin only. Historical ambassador records/campaigns. The referral loop is the active system; avoid creating or activating ambassador campaigns.</p>
      </div>

      <div className="p-4 space-y-8">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Campaigns</h2>
          <form onSubmit={createCampaign} className="grid gap-2 rounded-xl border border-border bg-card p-4 md:grid-cols-4">
            <input className="border rounded px-3 py-2 bg-background" placeholder="Campaign name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
            <input className="border rounded px-3 py-2 bg-background" type="datetime-local" value={form.starts_at ? toLocalInput(form.starts_at) : ''} onChange={e => setForm({ ...form, starts_at: new Date(e.target.value).toISOString() })} required />
            <input className="border rounded px-3 py-2 bg-background" type="datetime-local" value={form.ends_at ? toLocalInput(form.ends_at) : ''} onChange={e => setForm({ ...form, ends_at: new Date(e.target.value).toISOString() })} required />
            <select className="border rounded px-3 py-2 bg-background" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>
              <option value="draft">draft</option><option value="active">active</option><option value="ended">ended</option>
            </select>
            <Num label="Tier1 max" value={form.tier1_max_referrals} onChange={v => setForm({ ...form, tier1_max_referrals: v })} />
            <Num label="Tier1 reward (kobo)" value={form.tier1_reward_kobo} onChange={v => setForm({ ...form, tier1_reward_kobo: v })} />
            <Num label="Tier2 max" value={form.tier2_max_referrals} onChange={v => setForm({ ...form, tier2_max_referrals: v })} />
            <Num label="Tier2 reward (kobo)" value={form.tier2_reward_kobo} onChange={v => setForm({ ...form, tier2_reward_kobo: v })} />
            <Num label="Tier3 reward (kobo)" value={form.tier3_reward_kobo} onChange={v => setForm({ ...form, tier3_reward_kobo: v })} />
            <Num label="Vendor reward (kobo)" value={form.vendor_reward_kobo} onChange={v => setForm({ ...form, vendor_reward_kobo: v })} />
            <Num label="Listing reward (kobo)" value={form.listing_reward_kobo} onChange={v => setForm({ ...form, listing_reward_kobo: v })} />
            <Num label="Accommodation reward (kobo)" value={form.accommodation_reward_kobo} onChange={v => setForm({ ...form, accommodation_reward_kobo: v })} />
            <Num label="Transaction reward (kobo)" value={form.transaction_reward_kobo} onChange={v => setForm({ ...form, transaction_reward_kobo: v })} />
            <div className="flex items-end"><button disabled={saving} className="px-4 py-2 rounded bg-primary text-primary-foreground text-sm">{saving ? 'Saving…' : 'Create campaign'}</button></div>
          </form>

          <div className="space-y-2">
            {campaigns.map((c) => (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center gap-3 justify-between">
                <div>
                  <div className="font-medium">{c.name} <span className="text-xs px-2 py-0.5 rounded-full bg-muted ml-2">{c.status}</span></div>
                  <div className="text-xs text-muted-foreground">{new Date(c.starts_at).toLocaleString()} → {new Date(c.ends_at).toLocaleString()}</div>
                  <div className="text-xs text-muted-foreground mt-1">Reg tiers: {c.tier1_max_referrals}@{moneyKobo(c.tier1_reward_kobo)} / {c.tier2_max_referrals}@{moneyKobo(c.tier2_reward_kobo)} / then {moneyKobo(c.tier3_reward_kobo)} · vendor {moneyKobo(c.vendor_reward_kobo)} · listing {moneyKobo(c.listing_reward_kobo)} · accom {moneyKobo(c.accommodation_reward_kobo)} · tx {moneyKobo(c.transaction_reward_kobo)}</div>
                </div>
                <div className="flex gap-2 text-sm">
                  {c.status !== 'active' && <button onClick={() => setStatus(c.id, 'active')} className="px-3 py-1.5 rounded border">Activate</button>}
                  {c.status !== 'ended' && <button onClick={() => setStatus(c.id, 'ended')} className="px-3 py-1.5 rounded border">End</button>}
                  {c.status !== 'draft' && <button onClick={() => setStatus(c.id, 'draft')} className="px-3 py-1.5 rounded border">Draft</button>}
                </div>
              </div>
            ))}
            {campaigns.length === 0 && <p className="text-sm text-muted-foreground">No campaigns yet.</p>}
          </div>
        </section>

        <AmbassadorManager initialAmbassadors={initialAmbassadors} campaigns={campaigns} />
        <CodeManager />
        <RewardManager />
      </div>
    </div>
  );
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="text-xs">{label}
      <input className="border rounded px-2 py-1 w-full bg-background" type="number" value={value} onChange={e => onChange(+e.target.value)} />
    </label>
  );
}

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function AmbassadorManager({ initialAmbassadors, campaigns }: { initialAmbassadors: Ambassador[]; campaigns: Campaign[] }) {
  const [ambassadors, setAmbassadors] = useState<Ambassador[]>(initialAmbassadors);
  const [capById, setCapById] = useState<Record<string, string>>({});
  const [promote, setPromote] = useState({ email: '', campaign_id: '', reward_cap_kobo: '100000' });
  const [promoting, setPromoting] = useState(false);

  async function act(id: string, action: string) {
    const body: any = { action };
    if (action === 'approve') body.reward_cap_kobo = Number(capById[id] || 100000);
    const res = await fetch(`/api/admin/ambassadors/applications/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    setAmbassadors((as) => as.map((a) => a.id === id ? { ...a, ...json.ambassador } : a));
  }

  async function promoteUser(e: React.FormEvent) {
    e.preventDefault();
    setPromoting(true);
    try {
      const res = await fetch('/api/admin/ambassadors/applications', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: promote.email, campaign_id: promote.campaign_id || undefined, reward_cap_kobo: Number(promote.reward_cap_kobo) }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      // refresh list
      const list = await fetch('/api/admin/ambassadors/applications').then(r => r.json());
      if (list.ambassadors) setAmbassadors(list.ambassadors);
      setPromote((p) => ({ ...p, email: '' }));
      alert('Ambassador approved/created.');
    } catch (err: any) { alert(err.message); } finally { setPromoting(false); }
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Ambassadors (make / approve / manage)</h2>

      <form onSubmit={promoteUser} className="grid gap-2 rounded-xl border border-border bg-card p-4 md:grid-cols-4 items-end">
        <label className="text-xs md:col-span-2">User email
          <input className="border rounded px-3 py-2 w-full bg-background text-sm" placeholder="student@example.com" value={promote.email} onChange={e => setPromote({ ...promote, email: e.target.value })} required />
        </label>
        <label className="text-xs">Campaign (optional)
          <select className="border rounded px-3 py-2 w-full bg-background text-sm" value={promote.campaign_id} onChange={e => setPromote({ ...promote, campaign_id: e.target.value })}>
            <option value="">Active campaign (auto)</option>
            {campaigns.map((c: any) => <option key={c.id} value={c.id}>{c.name} ({c.status})</option>)}
          </select>
        </label>
        <label className="text-xs">Reward cap (kobo)
          <input className="border rounded px-3 py-2 w-full bg-background text-sm" type="number" value={promote.reward_cap_kobo} onChange={e => setPromote({ ...promote, reward_cap_kobo: e.target.value })} />
        </label>
        <div className="md:col-span-4"><button disabled={promoting} className="px-4 py-2 rounded bg-primary text-primary-foreground text-sm">{promoting ? 'Saving…' : 'Make / approve ambassador'}</button>
          <span className="text-xs text-muted-foreground ml-3">Creates (or upgrades) an ambassador for the campaign and approves them with the cap. The DB issues the ambassador code on approval.</span>
        </div>
      </form>

      <div className="space-y-2">
        {ambassadors.map((a) => (
          <div key={a.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap gap-3 justify-between">
            <div>
              <div className="font-medium">{a.profile?.full_name || a.user_id} <span className="text-xs text-muted-foreground">({a.profile?.email || 'no email'})</span></div>
              <div className="text-xs text-muted-foreground">{a.ambassador_campaigns?.name || a.ambassador_campaign_id} · status: <span className="font-medium">{a.status}</span>{a.demoted_at ? ' · DEMOTED' : ''}</div>
              <div className="text-xs text-muted-foreground">Earned: {moneyKobo(a.cumulative_reward_kobo)} / Cap: {moneyKobo(a.reward_cap_kobo)} · Tx reward total: {moneyKobo(a.cumulative_transaction_reward_kobo)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {a.status === 'pending' && (
                <>
                  <input className="border rounded px-2 py-1 w-32 bg-background" placeholder="cap (kobo)" value={capById[a.id] ?? String(a.reward_cap_kobo || 100000)} onChange={e => setCapById({ ...capById, [a.id]: e.target.value })} />
                  <button onClick={() => act(a.id, 'approve')} className="px-3 py-1.5 rounded bg-primary text-primary-foreground">Approve</button>
                </>
              )}
              {a.status === 'approved' && !a.demoted_at && <button onClick={() => act(a.id, 'demote')} className="px-3 py-1.5 rounded border border-destructive text-destructive">Demote to referral loop</button>}
              {a.status === 'approved' && <button onClick={() => act(a.id, 'suspend')} className="px-3 py-1.5 rounded border">Suspend</button>}
              {(a.status === 'suspended' || a.status === 'deactivated') && <button onClick={() => act(a.id, 'reactivate')} className="px-3 py-1.5 rounded border">Reactivate (needs cap)</button>}
            </div>
          </div>
        ))}
        {ambassadors.length === 0 && <p className="text-sm text-muted-foreground">No ambassadors yet.</p>}
      </div>
    </section>
  );
}

function CodeManager() {
  const [codes, setCodes] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [loaded, setLoaded] = useState(false);

  async function load(query = '') {
    const res = await fetch(`/api/admin/ambassadors/codes${query ? `?q=${encodeURIComponent(query)}` : ''}`);
    const json = await res.json();
    if (res.ok) setCodes(json.codes || []);
    setLoaded(true);
  }
  useEffect(() => { load(); }, []);

  async function toggle(c: any) {
    const status = c.status === 'active' ? 'inactive' : 'active';
    if (!confirm(`${status === 'inactive' ? 'Deactivate' : 'Reactivate'} code ${c.code}?`)) return;
    const res = await fetch(`/api/admin/ambassadors/codes/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    setCodes((cs) => cs.map((x) => x.id === c.id ? { ...x, ...json.code } : x));
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Referral codes (activate / deactivate)</h2>
      <div className="flex gap-2">
        <input className="border rounded px-3 py-2 bg-background text-sm" placeholder="Search code..." value={q} onChange={e => setQ(e.target.value)} />
        <button onClick={() => load(q)} className="px-3 py-2 rounded border text-sm">Search</button>
      </div>
      {!loaded ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-2">
          {codes.map((c) => (
            <div key={c.id} className="rounded-xl border border-border bg-card p-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-medium font-mono text-sm">{c.code} <span className="text-xs font-sans text-muted-foreground">({c.code_type}, {c.status})</span></div>
                <div className="text-xs text-muted-foreground">{c.profile?.full_name || c.owner_user_id} {c.profile?.email ? `· ${c.profile.email}` : ''}</div>
              </div>
              <button onClick={() => toggle(c)} className="px-3 py-1.5 rounded border text-sm">{c.status === 'active' ? 'Deactivate' : 'Activate'}</button>
            </div>
          ))}
          {codes.length === 0 && <p className="text-sm text-muted-foreground">No codes found.</p>}
        </div>
      )}
      <p className="text-xs text-muted-foreground">Deactivating a code prevents new attributions. Existing referrals remain. Demoted ambassadors&apos; ambassador codes are deactivated automatically by the system; their standard code stays active.</p>
    </section>
  );
}

function RewardManager() {
  const [rewards, setRewards] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refById, setRefById] = useState<Record<string, string>>({});
  useEffect(() => { (async () => {
    const res = await fetch('/api/admin/ambassadors/rewards');
    const json = await res.json();
    if (res.ok) setRewards(json.rewards || []);
    setLoaded(true);
  })(); }, []);

  async function act(id: string, action: string) {
    const body: any = { action };
    if (action === 'mark_paid') body.payment_reference = refById[id] || '';
    const res = await fetch(`/api/admin/ambassadors/rewards/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const json = await res.json();
    if (!res.ok) return alert(json.error || 'Failed');
    setRewards((rs) => rs.map((x) => x.id === id ? { ...x, ...json.reward } : x));
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Reward ledger (ambassador + loop prize)</h2>
      {!loaded ? <p className="text-sm text-muted-foreground">Loading…</p> : (
        <div className="space-y-2">
          {rewards.map((rw) => (
            <div key={rw.id} className="rounded-xl border border-border bg-card p-4 flex flex-wrap gap-3 justify-between">
              <div>
                <div className="font-medium">{rw.profile?.full_name || rw.user_id} <span className="text-xs text-muted-foreground">({rw.source_system}/{rw.action_type || 'prize'})</span></div>
                <div className="text-xs text-muted-foreground">{moneyKobo(rw.amount_kobo)} · {rw.status} · {new Date(rw.created_at).toLocaleString()}</div>
                {rw.payment_reference && <div className="text-xs text-muted-foreground">Ref: {rw.payment_reference}</div>}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                {rw.status === 'pending_payout' && <button onClick={() => act(rw.id, 'approve')} className="px-3 py-1.5 rounded border">Approve</button>}
                {(rw.status === 'pending_payout' || rw.status === 'approved') && (
                  <>
                    <input className="border rounded px-2 py-1 w-36 bg-background" placeholder="payment ref" value={refById[rw.id] || ''} onChange={e => setRefById({ ...refById, [rw.id]: e.target.value })} />
                    <button onClick={() => act(rw.id, 'mark_paid')} className="px-3 py-1.5 rounded bg-primary text-primary-foreground">Mark paid</button>
                  </>
                )}
                {rw.status !== 'paid' && rw.status !== 'voided' && <button onClick={() => act(rw.id, 'void')} className="px-3 py-1.5 rounded border">Void</button>}
              </div>
            </div>
          ))}
          {rewards.length === 0 && <p className="text-sm text-muted-foreground">No reward entries yet.</p>}
        </div>
      )}
    </section>
  );
}
