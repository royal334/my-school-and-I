'use client';

import { useState } from 'react';
import { usePostHogAnalytics } from '@/hooks/posthog-events';
import { POSTHOG_EVENTS } from '@/utils/constants/constants';

type Season = {
  id: string;
  name: string;
  starts_at: string;
  ends_at: string;
  status: string;
  registration_points: number;
  vendor_points: number;
  listing_points: number;
  accommodation_points: number;
  downline_bonus_points: number;
  min_points_for_prize: number;
  min_deep_action_referees_for_prize: number;
};

type Tier = { id: string; rank_from: number; rank_to: number; reward_kobo: number };

function moneyKobo(kobo: number) {
  return `₦${(Number(kobo || 0) / 100).toLocaleString()}`;
}

function isoLocal(iso: string) {
  return iso ? new Date(iso).toISOString().slice(0, 16) : '';
}

export function LoopAdmin({ initialSeasons, isSuperAdmin }: { initialSeasons: Season[]; isSuperAdmin: boolean }) {
  const [seasons, setSeasons] = useState<Season[]>(initialSeasons);
  const [selectedId, setSelectedId] = useState<string>(initialSeasons[0]?.id || '');
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [loadingTiers, setLoadingTiers] = useState(false);
  const [message, setMessage] = useState('');
  const [newSeason, setNewSeason] = useState({ name: '', starts_at: '', ends_at: '', status: 'draft' });
  const [newTier, setNewTier] = useState({ rank_from: '1', rank_to: '1', reward_kobo: '10000' });
  const [editSeason, setEditSeason] = useState<Season | null>(null);
  const [creatingSeason, setCreatingSeason] = useState(false);
  const [savingSeason, setSavingSeason] = useState(false);
  const [addingTier, setAddingTier] = useState(false);
  const { track } = usePostHogAnalytics();

  const selected = seasons.find((s) => s.id === selectedId) || null;

  async function loadTiers(id: string) {
    setLoadingTiers(true);
    try {
      const res = await fetch(`/api/admin/referrals/seasons/${id}/tiers`);
      const json = await res.json();
      setTiers(json.tiers || []);
    } finally {
      setLoadingTiers(false);
    }
  }

  function select(id: string) {
    setSelectedId(id);
    setEditSeason(null);
    setMessage('');
    if (id) loadTiers(id);
  }

  async function createSeason(e: React.FormEvent) {
    e.preventDefault();
    setCreatingSeason(true);
    setMessage('');
    try {
      const res = await fetch('/api/admin/referrals/seasons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newSeason, starts_at: new Date(newSeason.starts_at).toISOString(), ends_at: new Date(newSeason.ends_at).toISOString() }),
      });
      const json = await res.json();
      if (!res.ok) return setMessage(json.error || 'Failed');
      setSeasons((ss) => [json.season, ...ss]);
      setNewSeason({ name: '', starts_at: '', ends_at: '', status: 'draft' });
      select(json.season.id);
      setMessage('Season created. Configure prize tiers before it ends.');
      track(POSTHOG_EVENTS.referralSeasonCreated, { season_id: json.season?.id, status: json.season?.status });
    } finally {
      setCreatingSeason(false);
    }
  }

  async function saveSeason(e: React.FormEvent) {
    e.preventDefault();
    if (!editSeason || !isSuperAdmin) return;
    setSavingSeason(true);
    setMessage('');
    try {
      const res = await fetch(`/api/admin/referrals/seasons/${editSeason.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editSeason.name,
          status: editSeason.status,
          starts_at: new Date(editSeason.starts_at).toISOString(),
          ends_at: new Date(editSeason.ends_at).toISOString(),
          registration_points: editSeason.registration_points,
          vendor_points: editSeason.vendor_points,
          listing_points: editSeason.listing_points,
          accommodation_points: editSeason.accommodation_points,
          downline_bonus_points: editSeason.downline_bonus_points,
          min_points_for_prize: editSeason.min_points_for_prize,
          min_deep_action_referees_for_prize: editSeason.min_deep_action_referees_for_prize,
        }),
      });
      const json = await res.json();
      if (!res.ok) return setMessage(json.error || 'Failed');
      setSeasons((ss) => ss.map((s) => s.id === json.season.id ? json.season : s));
      setEditSeason(null);
      setMessage('Season saved. Point values apply to newly awarded points only.');
      track(POSTHOG_EVENTS.referralSeasonUpdated, { season_id: json.season?.id, status: json.season?.status });
    } finally {
      setSavingSeason(false);
    }
  }

  async function addTier(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedId || !isSuperAdmin) return;
    setAddingTier(true);
    setMessage('');
    try {
      const res = await fetch(`/api/admin/referrals/seasons/${selectedId}/tiers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rank_from: Number(newTier.rank_from),
          rank_to: Number(newTier.rank_to),
          reward_kobo: Number(newTier.reward_kobo),
        }),
      });
      const json = await res.json();
      if (!res.ok) return setMessage(json.error || 'Failed');
      setTiers((ts) => [...ts, json.tier].sort((a, b) => a.rank_from - b.rank_from));
      setMessage('Prize tier added.');
      track(POSTHOG_EVENTS.referralTierCreated, { season_id: selectedId, tier_id: json.tier?.id });
    } finally {
      setAddingTier(false);
    }
  }

  async function deleteTier(id: string) {
    if (!isSuperAdmin || !confirm('Delete this prize tier?')) return;
    const res = await fetch(`/api/admin/referrals/tiers/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!res.ok) return setMessage(json.error || 'Failed');
    setTiers((ts) => ts.filter((t) => t.id !== id));
  }

  async function refreshLeaderboard() {
    const res = await fetch('/api/admin/referrals/leaderboard/refresh', { method: 'POST' });
    const json = await res.json();
    setMessage(res.ok ? 'Leaderboard materialized view refreshed.' : (json.error || 'Failed'));
  }

  return (
    <div className="space-y-6">
      {message && <p className="rounded-lg border border-border bg-muted p-3 text-sm">{message}</p>}

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Referral loop seasons</h2>
          <button onClick={refreshLeaderboard} className="px-3 py-1.5 rounded border text-sm">Refresh leaderboard view</button>
        </div>
        <div className="space-y-2">
          {seasons.map((s) => (
            <button
              key={s.id}
              onClick={() => select(s.id)}
              className={`w-full text-left rounded-xl border p-3 text-sm ${s.id === selectedId ? 'border-primary bg-primary-50 dark:bg-primary-950/30' : 'border-border bg-card'}`}
            >
              <div className="font-medium">{s.name} <span className="text-xs text-muted-foreground">({s.status})</span></div>
                            <div className="text-xs text-muted-foreground">
                {new Date(s.starts_at).toLocaleDateString()} – {new Date(s.ends_at).toLocaleDateString()} ·{' '}
                {s.registration_points}/{s.vendor_points}/{s.listing_points}/{s.accommodation_points} pts (+ downline {s.downline_bonus_points})
              </div>
            </button>
          ))}
          {seasons.length === 0 && <p className="text-sm text-muted-foreground">No seasons yet. Create one below.</p>}
        </div>

        {selected && (!editSeason ? (
          <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm space-y-1">
              <div className="font-medium">{selected.name}</div>
              <div className="text-xs text-muted-foreground">
                Eligibility: ≥ {selected.min_points_for_prize} pts and ≥ {selected.min_deep_action_referees_for_prize} deep-action referees ·
                Downline bonus: {selected.downline_bonus_points} pts
              </div>
            </div>
            {isSuperAdmin && <button onClick={() => setEditSeason(selected)} className="px-3 py-1.5 rounded border text-sm">Edit season</button>}
          </div>
        ) : (
          <form onSubmit={saveSeason} className="rounded-xl border border-border bg-card p-4 grid gap-3 md:grid-cols-3 text-xs">
            <label className="md:col-span-2">Name
              <input className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={editSeason.name} onChange={e => setEditSeason({ ...editSeason, name: e.target.value })} />
            </label>
            <label>Status
              <select className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={editSeason.status} onChange={e => setEditSeason({ ...editSeason, status: e.target.value })}>
                <option value="draft">draft</option><option value="active">active</option><option value="ended">ended</option>
              </select>
            </label>
            <label>Starts at
              <input type="datetime-local" className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={isoLocal(editSeason.starts_at)} onChange={e => setEditSeason({ ...editSeason, starts_at: e.target.value })} />
            </label>
            <label>Ends at
              <input type="datetime-local" className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={isoLocal(editSeason.ends_at)} onChange={e => setEditSeason({ ...editSeason, ends_at: e.target.value })} />
            </label>
            {([
              ['registration_points', 'Registration pts'],
              ['vendor_points', 'Vendor pts'],
              ['listing_points', 'Listing pts'],
              ['accommodation_points', 'Accommodation pts'],
              ['downline_bonus_points', 'Downline bonus pts'],
              ['min_points_for_prize', 'Min pts for prize'],
              ['min_deep_action_referees_for_prize', 'Min deep-action referees'],
            ] as const).map(([key, label]) => (
              <label key={key}>{label}
                <input type="number" className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={editSeason[key]} onChange={e => setEditSeason({ ...editSeason, [key]: Number(e.target.value) })} />
              </label>
            ))}
            <div className="md:col-span-3 flex gap-2">
              <button type="submit" disabled={savingSeason} className="px-3 py-1.5 rounded bg-primary text-primary-foreground text-sm disabled:opacity-60 disabled:cursor-not-allowed">
                {savingSeason ? 'Saving…' : 'Save season'}
              </button>
              <button type="button" onClick={() => setEditSeason(null)} disabled={savingSeason} className="px-3 py-1.5 rounded border text-sm disabled:opacity-60 disabled:cursor-not-allowed">Cancel</button>
            </div>
          </form>
        ))}
      </section>

      {selected && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Prize tiers — {selected.name}</h2>
          {loadingTiers ? <p className="text-sm text-muted-foreground">Loading…</p> : (
            <div className="space-y-2">
              {tiers.map((t) => (
                <div key={t.id} className="rounded-xl border border-border bg-card p-3 flex items-center justify-between text-sm">
                  <span>Rank {t.rank_from}{t.rank_to !== t.rank_from ? `–${t.rank_to}` : ''} · {moneyKobo(t.reward_kobo)}</span>
                  {isSuperAdmin && <button onClick={() => deleteTier(t.id)} className="text-xs text-destructive">Delete</button>}
                </div>
              ))}
              {tiers.length === 0 && <p className="text-sm text-muted-foreground">No tiers configured yet. Prize tiers are intentionally editable until the season ends.</p>}
            </div>
          )}
          {isSuperAdmin && (
            <form onSubmit={addTier} className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-4 text-xs">
              <label>Rank from<input type="number" className="border rounded px-2 py-1.5 ml-2 bg-background text-sm w-20" value={newTier.rank_from} onChange={e => setNewTier({ ...newTier, rank_from: e.target.value })} /></label>
              <label>Rank to<input type="number" className="border rounded px-2 py-1.5 ml-2 bg-background text-sm w-20" value={newTier.rank_to} onChange={e => setNewTier({ ...newTier, rank_to: e.target.value })} /></label>
              <label>Reward (kobo)<input type="number" className="border rounded px-2 py-1.5 ml-2 bg-background text-sm w-32" value={newTier.reward_kobo} onChange={e => setNewTier({ ...newTier, reward_kobo: e.target.value })} /></label>
              <button type="submit" disabled={addingTier} className="px-3 py-1.5 rounded bg-primary text-primary-foreground text-sm disabled:opacity-60 disabled:cursor-not-allowed">
                {addingTier ? 'Adding…' : 'Add tier'}
              </button>
            </form>
          )}
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Create season</h2>
        <form onSubmit={createSeason} className="grid gap-2 md:grid-cols-4 rounded-xl border border-border bg-card p-4 text-xs">
          <label className="md:col-span-2">Name
            <input className="border rounded px-2 py-1.5 w-full bg-background text-sm" placeholder="Season 1" value={newSeason.name} onChange={e => setNewSeason({ ...newSeason, name: e.target.value })} required />
          </label>
          <label>Starts at
            <input type="datetime-local" className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={newSeason.starts_at} onChange={e => setNewSeason({ ...newSeason, starts_at: e.target.value })} required />
          </label>
          <label>Ends at
            <input type="datetime-local" className="border rounded px-2 py-1.5 w-full bg-background text-sm" value={newSeason.ends_at} onChange={e => setNewSeason({ ...newSeason, ends_at: e.target.value })} required />
          </label>
          <button type="submit" disabled={creatingSeason} className="md:col-span-4 w-fit px-3 py-1.5 rounded bg-primary text-primary-foreground text-sm disabled:opacity-60 disabled:cursor-not-allowed">
            {creatingSeason ? 'Creating…' : 'Create season'}
          </button>
        </form>
      </section>
    </div>
  );
}
